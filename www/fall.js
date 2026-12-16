// 꿈 탈출 (physics co-op puzzle) — Human: Fall Flat style wobbly character on Rapier physics.
// Loaded lazily by index.html when the "협동 퍼즐" mode starts.
import RAPIER from './rapier.mjs';
import * as COS from './cosmetics.js';

export async function createFall(ctx){
  await RAPIER.init();
  const THREE = ctx.THREE, scene = ctx.scene;
  const G = 18, DT = 1/60;
  const B = {WORLD:1, PLAYER:2, HAND:4, REMOTE:8};
  const grp = (m, f) => ((m & 0xffff) << 16) | (f & 0xffff);
  const V = (x=0, y=0, z=0) => new THREE.Vector3(x, y, z);
  const v3 = o => V(o.x, o.y, o.z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PAL = {floor:'#eadbc4', floor2:'#c8e0cf', wall:'#9fc5e8', wall2:'#f4b6c2', trim:'#fffaf0', crate:'#e9a96b', crate2:'#9ad0c2', lever:'#ef476f', plate:'#ffd166', door:'#8ecae6', bridge:'#cdb4db', metal:'#adb5bd', rope:'#d4a373', exit:'#ffffff'};

  // ---------- shared materials ----------
  const matCache = {};
  const clay = (c, o={}) => { const k = c + JSON.stringify(o); if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial(Object.assign({color:c, roughness:0.88, metalness:0, flatShading:true}, o)); return matCache[k]; };
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  const root = new THREE.Group(); scene.add(root);
  let myRT = [];
  const rt = (...ms) => { for (const m of ms){ myRT.push(m); ctx.raycastTargets.push(m); } };

  let world = null, ground = null, L = null, lvIdx = 0, props = {}, mechs = [], meshes = [], remote = {}, bob = null, cps = [], doorsState = {};
  let netT = 0, stateT = 0, clearT = null, exitSent = false, t0 = 0, levelT0 = 0;
  const hostId = () => ctx.hostId();
  const amHost = () => ctx.isHost();

  // ---------- level building helpers ----------
  function addMesh(geo, mat, pos, quat, scl){ const m = new THREE.Mesh(geo, mat); if (pos) m.position.copy(pos); if (quat) m.quaternion.copy(quat); if (scl) m.scale.copy(scl); m.castShadow = true; m.receiveShadow = true; root.add(m); meshes.push(m); return m; }
  const eul = (rx=0, ry=0, rz=0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  function S(x, y, z, sx, sy, sz, col=PAL.floor, o={}){ // static box (center, full size)
    const q = eul(o.rx, o.ry, o.rz);
    const cd = RAPIER.ColliderDesc.cuboid(sx/2, sy/2, sz/2).setTranslation(x, y, z).setRotation(q).setFriction(o.fr ?? 0.9).setCollisionGroups(grp(B.WORLD, 0xffff));
    const c = world.createCollider(cd, ground);
    const m = addMesh(boxG, clay(col), V(x, y, z), q, V(sx, sy, sz)); rt(m);
    return {c, m};
  }
  function propBox(id, x, y, z, sx, sy, sz, col, dens=25, o={}){
    const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(eul(o.rx, o.ry, o.rz)).setLinearDamping(0.1).setAngularDamping(0.4).setCcdEnabled(true);
    const body = world.createRigidBody(bd);
    world.createCollider(RAPIER.ColliderDesc.cuboid(sx/2, sy/2, sz/2).setDensity(dens).setFriction(0.8).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const g = new THREE.Group(); root.add(g); meshes.push(g);
    const m = new THREE.Mesh(boxG, clay(col)); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; g.add(m);
    if (o.crate){ const e = clay('#c77d43'); for (const [a, b, c2] of [[sx+0.02, 0.08, 0.08], [0.08, sy+0.02, 0.08]]) for (const sgn of [-1, 1]){ const s = new THREE.Mesh(boxG, e); s.scale.set(a, b, sz + 0.02); s.position.set(a < 0.5 ? sgn*(sx/2 - 0.04) : 0, b < 0.5 ? sgn*(sy/2 - 0.04) : 0, 0); g.add(s); } }
    return addProp(id, body, g, o);
  }
  function addProp(id, body, g, o={}){ const p = {id, body, g, owner:hostId(), tgt:null, grp:o.grp || id, relT:0, held:0}; props[id] = p; rt(...g.children.filter(c => c.isMesh)); return p; }
  function kin(id, x, y, z, sx, sy, sz, col){ // kinematic box mechanism
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(sx/2, sy/2, sz/2).setFriction(0.9).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const g = new THREE.Group(); root.add(g); meshes.push(g); const m = new THREE.Mesh(boxG, clay(col)); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; g.add(m); rt(m);
    return {id, body, g, base:V(x, y, z), cur:0};
  }
  function sign(x, y, z, text, ry=0){ const s = ctx.labelSprite(text, '#2b2d42', 'rgba(255,255,255,.94)', 1024, 6.5); s.position.set(x, y, z); root.add(s); meshes.push(s); }
  function lever(id, x, y, z, o={}){ // handle rotates about X axis
    S(x, y + 0.15, z, 0.7, 0.3, 0.7, PAL.metal, {noTrim:true});
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + 0.3, z).setAngularDamping(2).setCanSleep(false));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.07, 0.55, 0.07).setTranslation(0, 0.55, 0).setDensity(40).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    world.createCollider(RAPIER.ColliderDesc.ball(0.16).setTranslation(0, 1.12, 0).setDensity(40).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const j = world.createImpulseJoint(RAPIER.JointData.revolute({x, y: y + 0.3, z}, {x:0, y:0, z:0}, {x:1, y:0, z:0}), ground, body, true);
    j.setLimits(-1.05, 1.05); if (o.spring) j.configureMotorPosition(0, 120, 30);
    const g = new THREE.Group(); root.add(g); meshes.push(g);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8), clay(PAL.metal)); st.position.y = 0.55; st.castShadow = true; g.add(st);
    const kn = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), clay(PAL.lever)); kn.position.y = 1.12; kn.castShadow = true; g.add(kn);
    const p = addProp(id, body, g); p.lever = true; p.joint = j; return p;
  }
  function rope(id, x, y, z, n=7){ // chain hanging from fixed point
    const segs = []; let prev = ground, prevAnchor = {x, y, z};
    for (let i=0;i<n;i++){
      const cy = y - 0.3 - i*0.6;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, cy, z).setLinearDamping(0.15).setAngularDamping(0.6).setCanSleep(false));
      world.createCollider(RAPIER.ColliderDesc.capsule(0.22, 0.08).setDensity(60).setCollisionGroups(grp(B.WORLD, B.HAND | B.REMOTE | B.WORLD)), body);
      world.createImpulseJoint(RAPIER.JointData.spherical(prevAnchor, {x:0, y:0.3, z:0}), prev, body, true);
      prev = body; prevAnchor = {x:0, y:-0.3, z:0};
      const g = new THREE.Group(); root.add(g); meshes.push(g);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 3, 8), clay(i === n-1 ? '#bc6c25' : PAL.rope)); m.castShadow = true; g.add(m);
      segs.push(addProp(`${id}_${i}`, body, g, {grp:id}));
    }
    S(x, y + 0.15, z, 0.5, 0.3, 0.5, PAL.metal, {noTrim:true});
    return segs;
  }
  function plate(id, x, y, z, need=1, sx=1.6, sz=1.6){
    S(x, y - 0.05, z, sx + 0.3, 0.1, sz + 0.3, '#6c757d', {noTrim:true});
    const m = addMesh(boxG, clay(PAL.plate, {emissive:'#7a5c00', emissiveIntensity:0.25}), V(x, y + 0.06, z), null, V(sx, 0.12, sz));
    const lab = ctx.labelSprite(`0/${need}`, '#fff', 'rgba(0,0,0,.55)', 256, 1.1); lab.position.set(x, y + 1.1, z); root.add(lab); meshes.push(lab);
    const mech = {type:'plate', id, x, y, z, sx, sz, need, m, lab, n:0, shown:-1, on:false}; mechs.push(mech); return mech;
  }
  function zone(x1, y1, z1, x2, y2, z2){ return {x1:Math.min(x1,x2), y1:Math.min(y1,y2), z1:Math.min(z1,z2), x2:Math.max(x1,x2), y2:Math.max(y1,y2), z2:Math.max(z1,z2)}; }
  const inZone = (zn, p) => p.x >= zn.x1 && p.x <= zn.x2 && p.y >= zn.y1 && p.y <= zn.y2 && p.z >= zn.z1 && p.z <= zn.z2;
  function exitPortal(x, y, z){
    const g = new THREE.Group(); g.position.set(x, y, z); root.add(g); meshes.push(g);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.22, 12, 48), new THREE.MeshStandardMaterial({color:'#ffffff', emissive:'#9bf6ff', emissiveIntensity:1.2})); ring.rotation.x = Math.PI/2; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 40), new THREE.MeshBasicMaterial({color:'#bde0fe', transparent:true, opacity:0.45, side:THREE.DoubleSide})); disc.rotation.x = -Math.PI/2; g.add(disc);
    const lab = ctx.labelSprite('출구 · 뛰어내리세요', '#2b2d42', 'rgba(255,255,255,.95)', 512, 3); lab.position.y = 3.2; g.add(lab);
    return g;
  }
  function clouds(n, cx, cz, spread){ const cm = new THREE.MeshStandardMaterial({color:'#ffffff', roughness:1, flatShading:true, transparent:true, opacity:0.92});
    for (let i=0;i<n;i++){ const g = new THREE.Group(); const k = 2 + Math.random()*4; for (let j=0;j<5;j++){ const s = new THREE.Mesh(new THREE.IcosahedronGeometry(k*(0.5 + Math.random()*0.5), 1), cm); s.position.set((j-2)*k*0.7, Math.random()*k*0.3, Math.random()*k*0.4); g.add(s); }
      const sx = (Math.random() < 0.5 ? -1 : 1)*(18 + Math.random()*spread*0.5); g.position.set(cx + sx, -22 + Math.random()*16, cz + (Math.random()-0.5)*spread); root.add(g); meshes.push(g); } }
  function island(x, z, sx, sz, top, col){ // floating island: slab + rocky underside
    S(x, top - 0.5, z, sx, 1, sz, col);
    const m = addMesh(new THREE.ConeGeometry(Math.max(sx, sz)*0.62, Math.max(sx, sz)*0.9, 7), clay('#b5a397'), V(x, top - 1 - Math.max(sx, sz)*0.45, z), eul(Math.PI, 0, 0)); m.castShadow = false;
  }

  // ---------- levels ----------
  const LEVELS = [
    {name:'구름 정원', hint:'꿈 1 · 구름 정원', sky:'#a9d1f5', build(N){
      island(0, 0, 12, 12, 0, PAL.floor); cps.push({zn:zone(-6,-1,-6, 6,6,6), at:V(0, 1.3, 0)});
      sign(0, 2.6, -3.5, '왼손 · 오른손으로 잡기');
      propBox('c1', 3, 0.5, 2.5, 1, 1, 1, PAL.crate, 25, {crate:true});
      // ledge wall
      S(0, 0.3, 11, 12, 2.6, 10, PAL.floor2); sign(0, 3.5, 5.6, '위를 보고 잡기 → 아래를 보며 앞으로');
      cps.push({zn:zone(-6,1.4,6.5, 6,8,15.5), at:V(0, 2.9, 10)});
      // door wall with plate + crate
      S(-3.8, 3.1, 16.25, 4.4, 3, 0.5, PAL.wall); S(3.8, 3.1, 16.25, 4.4, 3, 0.5, PAL.wall); S(0, 4.3, 16.25, 3.2, 0.6, 0.5, PAL.wall);
      const d = kin('door1', 0, 2.9, 16.25, 3.1, 2.6, 0.4, PAL.door); d.type = 'slide'; d.dy = 2.7; mechs.push(d);
      plate('p1', -3.5, 1.6, 12, 1); propBox('c2', 3.5, 2.2, 12.5, 1.1, 1.1, 1.1, PAL.crate, 25, {crate:true});
      sign(0, 4.1, 13.8, '상자를 노란 발판 위로');
      // after door
      S(0, 0.3, 21.25, 12, 2.6, 9.5, PAL.floor);
      cps.push({zn:zone(-6,1.4,16.6, 6,8,26), at:V(0, 2.9, 19)});
      const lv = lever('l1', -4, 1.6, 22.5); sign(-4, 3.9, 22.5, '레버를 잡고 당기기');
      const br = kin('bridge1', 0, 1.35, 28.5, 3.4, 0.5, 5, PAL.bridge); br.type = 'draw'; br.hinge = V(0, 1.35, 31); mechs.push(br);
      mechs.push({type:'leverDoor', id:'l1', lever:lv, door:'bridge1', latch:true});
      // tower island
      S(0, 0.3, 38, 12, 2.6, 14, PAL.floor2);
      cps.push({zn:zone(-6,1.4,31, 6,8,45), at:V(0, 2.9, 34)});
      S(0, 3.5, 44, 12, 4, 4, PAL.wall2); // wall up to y 5.5
      S(-2.5, 2.75, 41.6, 2.4, 0.3, 0.8, PAL.wall, {noTrim:true}); S(2.2, 4.0, 41.6, 2.4, 0.3, 0.8, PAL.wall, {noTrim:true});
      propBox('c3', -3.5, 2.2, 36, 1, 1, 1, PAL.crate2, 25, {crate:true});
      sign(0, 3.6, 39.5, '턱을 잡고 올라가기');
      S(0, 5.25, 49, 12, 0.5, 6, PAL.floor);
      cps.push({zn:zone(-6,5.4,42, 6,12,52), at:V(0, 6.8, 47)});
      exitPortal(0, 3.5, 55.5); this.exit = zone(-3, -12, 53, 3, 3.6, 58);
      clouds(14, 0, 25, 90);
      return {spawn:V(0, 1.3, -2), voidY:-14};
    }},
    {name:'바람개비 섬', hint:'꿈 2 · 바람개비 섬', sky:'#f7c6d9', build(N){
      island(0, 0, 12, 12, 0, PAL.floor); cps.push({zn:zone(-6,-1,-6, 6,6,6), at:V(0, 1.3, 0)});
      sign(0, 2.6, -3.5, `꿈 2 · ${N}명`);
      // swing ropes over a drop
      S(0, 4.9, 6.6, 12, 0.4, 0.4, PAL.metal, {noTrim:true});
      rope('r1', -2, 4.7, 6.6, 6); rope('r2', 2, 4.7, 6.6, 6);
      S(-6, 2.45, 6.6, 0.4, 4.9, 0.4, PAL.metal, {noTrim:true}); S(6, 2.45, 6.6, 0.4, 4.9, 0.4, PAL.metal, {noTrim:true});
      sign(0, 3.0, 3.8, '밧줄 잡고 앞으로 달리다 놓기');
      island(0, 13, 10, 8, -1.6, PAL.floor2); cps.push({zn:zone(-5,-2.6,9, 5,5,17), at:V(0, -0.2, 12.5)});
      // windmill
      const wm = {type:'spin', id:'wm', body:null, g:null, c:V(0, -0.8, 23.4), w:0.45}; {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(wm.c.x, wm.c.y, wm.c.z));
        const g = new THREE.Group(); root.add(g); meshes.push(g);
        for (let i=0;i<4;i++){ const a = i*Math.PI/2; const cx = Math.cos(a)*3, cz = Math.sin(a)*3;
          world.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.2, 0.75).setTranslation(cx, 0, cz).setRotation(eul(0, -a, 0)).setFriction(1).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
          const m = new THREE.Mesh(boxG, clay(i % 2 ? '#ffadad' : '#a0c4ff')); m.scale.set(6, 0.4, 1.5); m.position.set(cx, 0, cz); m.rotation.y = -a; m.castShadow = m.receiveShadow = true; g.add(m); rt(m); }
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.7, 16), clay('#ffd166')); g.add(hub); world.createCollider(RAPIER.ColliderDesc.cylinder(0.35, 0.8).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
        S(wm.c.x, wm.c.y - 4.2, wm.c.z, 0.6, 7.6, 0.6, PAL.metal, {noTrim:true});
        wm.body = body; wm.g = g; mechs.push(wm); }
      sign(0, 1.4, 16, '바람개비를 타고 건너기');
      const Z = 35; // co-op gate island
      island(0, Z, 12, 8, 0, PAL.floor); cps.push({zn:zone(-6,-1,Z-4, 6,6,Z+4), at:V(0, 1.3, Z-1)});
      S(-3.9, 2, Z+4.25, 4.2, 4, 0.5, PAL.wall); S(3.9, 2, Z+4.25, 4.2, 4, 0.5, PAL.wall); S(0, 3.6, Z+4.25, 3.6, 0.8, 0.5, PAL.wall);
      const gd = kin('gate2', 0, 1.6, Z+4.25, 3.5, 3.2, 0.4, PAL.door); gd.type = 'slide'; gd.dy = 3.0; mechs.push(gd);
      const la = lever('la', -4.5, 0, Z-1.5, {spring:true}), lb = lever('lb', 4.5, 0, Z+1.5, {spring:true});
      mechs.push({type:'leverGate', id:'g2', levers: N >= 2 ? [la, lb] : [la], door:'gate2'});
      sign(0, 4.6, Z+2, N >= 2 ? '레버 두 개를 동시에!' : '레버를 당긴 채 버티기');
      // high wall with crates
      const W = Z + 11;
      island(0, W, 12, 13, 0, PAL.floor2); cps.push({zn:zone(-6,-1,W-6.4, 6,6,W+4), at:V(0, 1.3, W-4)});
      S(0, 1.7, W+5.5, 12, 3.4, 2, PAL.wall2);
      propBox('c4', -3, 0.6, W-3, 1.2, 1.2, 1.2, PAL.crate, 22, {crate:true}); propBox('c5', 3, 0.6, W-2, 1.2, 1.2, 1.2, PAL.crate2, 22, {crate:true}); propBox('c6', 0, 0.5, W-0.5, 1, 1, 1, PAL.crate, 22, {crate:true});
      sign(0, 4.6, W+1, '상자를 쌓거나 친구 밟고 넘기');
      S(0, 3.15, W+9, 12, 0.5, 5, PAL.floor);
      cps.push({zn:zone(-6,3.3,W+6.5, 6,10,W+12), at:V(0, 4.8, W+8)});
      exitPortal(0, 1.5, W+14.5); this.exit = zone(-3, -12, W+12, 3, 1.6, W+17);
      clouds(14, 0, 30, 90);
      return {spawn:V(0, 1.3, -2), voidY:-14};
    }},
  ];

  // ---------- character (Bob) ----------
  const SH = [V(0.38, 0.22, 0.02), V(-0.38, 0.22, 0.02)]; // [left, right] (local +x is the character's left)
  function makeBobMesh(color, name, isMe, cos){
    const eq = Object.assign({}, COS.DEFAULT_EQ, cos || {}), pt = COS.paintOf(eq, null);
    const tint = pt.color ? new THREE.Color(pt.color) : new THREE.Color('#ffffff').lerp(new THREE.Color(color), 0.45);
    const skin = new THREE.MeshStandardMaterial({color:tint, roughness:pt.metal ? 0.25 : 0.75, metalness:pt.metal}), capM = new THREE.MeshStandardMaterial({color, roughness:0.6});
    const g = new THREE.Group(); root.add(g);
    const torso = new THREE.Group(); g.add(torso);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.6, 6, 14), skin); torso.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), skin); head.position.y = 0.72; torso.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 8, 0, Math.PI*2, 0, Math.PI*0.5), capM); cap.position.y = 0.76; torso.add(cap);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16, 1, false, -Math.PI/2, Math.PI), capM); brim.position.set(0, 0.77, 0.16); brim.scale.z = 1.2; torso.add(brim);
    const eyeM = new THREE.MeshBasicMaterial({color:'#2b2d42'}); for (const s of [-1, 1]){ const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), eyeM); e.position.set(s*0.085, 0.72, 0.245); torso.add(e); }
    const seg = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), skin); m.castShadow = true; g.add(m); return m; };
    const arms = [seg(), seg()], legs = [[seg(), seg()], [seg(), seg()]];
    const hands = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), skin); m.castShadow = true; g.add(m); return m; });
    const feet = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skin); m.scale.set(1, 0.7, 1.5); m.castShadow = true; g.add(m); return m; });
    const hA = new THREE.Group(); hA.position.y = 0.72; torso.add(hA); const bA = new THREE.Group(); bA.position.set(0, 0.12, -0.02); torso.add(bA);
    const hi = COS.buildHead(eq.hat), fi = COS.buildHead(eq.face), bi = COS.buildBack(eq.back);
    if (hi){ hA.add(hi); cap.visible = brim.visible = false; } if (fi) hA.add(fi); if (bi) bA.add(bi);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const label = ctx.labelSprite(name, '#fff', 'rgba(0,0,0,.5)', 512, 2); label.position.y = 1.35; torso.add(label); label.visible = !isMe;
    const stars = new THREE.Group(); for (let i=0;i<3;i++){ const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({color:'#ffd23f'})); stars.add(s); } stars.position.y = 1.1; stars.visible = false; torso.add(stars);
    return {g, torso, arms, legs, hands, feet, stars, phase:Math.random()*6, ft:[V(), V()], fw:[0, 0]};
  }
  function setSeg(m, a, b, r){ const d = V().subVectors(b, a), l = d.length() || 1e-4; m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.divideScalar(l)); m.scale.set(r, l, r); }
  function poseBob(vis, pos, quat, hands, vel, grounded, ko, dt){
    vis.torso.position.copy(pos); vis.torso.quaternion.copy(quat);
    vis.stars.visible = ko; if (ko){ vis.stars.rotation.y += dt*6; vis.stars.children.forEach((s, i) => s.position.set(Math.cos(i*2.1)*0.35, 0, Math.sin(i*2.1)*0.35)); }
    for (let i=0;i<2;i++){ const sh = SH[i].clone().applyQuaternion(quat).add(pos); setSeg(vis.arms[i], sh, hands[i], 0.085); vis.hands[i].position.copy(hands[i]); }
    // legs: procedural walk
    COS.animCos(vis.torso, performance.now()/1000, Math.hypot(vel.x, vel.z));
    const hs = Math.hypot(vel.x, vel.z), fwd = V(0, 0, 1).applyQuaternion(quat); fwd.y = 0; fwd.normalize();
    vis.phase += dt * (grounded ? 2.2 + hs*2.4 : 3);
    for (let i=0;i<2;i++){
      const hip = V(i ? -0.14 : 0.14, -0.5, 0).applyQuaternion(quat).add(pos);
      let foot;
      if (ko) foot = hip.clone().add(V(0, -0.6, 0.25).applyQuaternion(quat));
      else if (grounded){ const s = Math.sin(vis.phase + i*Math.PI), k = Math.min(1, hs/3.5); foot = V(hip.x, pos.y - 1.12, hip.z).addScaledVector(fwd, s*0.38*k); foot.y += Math.max(0, Math.cos(vis.phase + i*Math.PI))*0.22*k; }
      else foot = hip.clone().add(V(0, -0.55 + Math.sin(vis.phase + i*Math.PI)*0.12, 0.12 + Math.cos(vis.phase*1.3 + i)*0.15).applyQuaternion(quat));
      const d = hip.distanceTo(foot), half = Math.min(0.31, d/2), bend = Math.sqrt(Math.max(0, 0.31*0.31 - half*half));
      const knee = hip.clone().lerp(foot, 0.5).addScaledVector(fwd, bend);
      setSeg(vis.legs[i][0], hip, knee, 0.1); setSeg(vis.legs[i][1], knee, foot, 0.09); vis.feet[i].position.copy(foot); vis.feet[i].quaternion.copy(quat);
    }
  }

  function makeMe(){
    const sp = L.spawn.clone().add(V((ctx.myIdx() - 1.5)*1.1, 0, 0));
    const tb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(sp.x, sp.y, sp.z).setAngularDamping(1.5).setLinearDamping(0.05).setCcdEnabled(true).setCanSleep(false));
    const tc = world.createCollider(RAPIER.ColliderDesc.capsule(0.3, 0.3).setDensity(220).setFriction(0.15).setCollisionGroups(grp(B.PLAYER, B.WORLD | B.REMOTE)), tb);
    const hands = SH.map(s => { const p = s.clone().add(sp).add(V(0, -0.5, 0.1));
      const hb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setLinearDamping(1.2).setCcdEnabled(true).setCanSleep(false));
      const hc = world.createCollider(RAPIER.ColliderDesc.ball(0.12).setDensity(600).setFriction(1.2).setCollisionGroups(grp(B.HAND, B.WORLD | B.REMOTE)), hb);
      world.createImpulseJoint(RAPIER.JointData.rope(1.0, {x:s.x, y:s.y, z:s.z}, {x:0, y:0, z:0}), tb, hb, true);
      return {b:hb, c:hc, joint:null, on:false, target:null}; });
    const cl = ctx.color(ctx.myId());
    return {tb, tc, hands, vis:makeBobMesh(cl, ctx.name(ctx.myId()), true, ctx.cos(ctx.myId())), ko:0, jumpT:0, gnd:false, gBody:null, pv:V(), face:0, lastSafe:null, fallFrom:sp.y, cp:0, held:new Set()};
  }
  function makeRemote(id){
    const mk = (shape, m) => { const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -100, 0)); world.createCollider(shape.setCollisionGroups(grp(B.REMOTE, B.WORLD | B.PLAYER | B.HAND)).setDensity(1), b); return b; };
    return {id, tb:mk(RAPIER.ColliderDesc.capsule(0.3, 0.3)), hb:[mk(RAPIER.ColliderDesc.ball(0.12)), mk(RAPIER.ColliderDesc.ball(0.12))],
      vis:makeBobMesh(ctx.color(id), ctx.name(id), false, ctx.cos(id)), p:V(0, -100, 0), q:new THREE.Quaternion(), h:[V(0,-100,0), V(0,-100,0)], v:V(), tgt:null, ko:false, gnd:true};
  }

  // ---------- level load ----------
  function clearAll(){
    for (const m of meshes){ root.remove(m); }
    meshes = []; for (const v of [bob && bob.vis, ...Object.values(remote).map(r => r.vis)]) if (v) root.remove(v.g);
    for (const m of myRT){ const i = ctx.raycastTargets.indexOf(m); if (i >= 0) ctx.raycastTargets.splice(i, 1); } myRT = [];
    if (world){ world.free(); world = null; }
    props = {}; mechs = []; remote = {}; cps = []; doorsState = {}; bob = null; clearT = null; exitSent = false;
  }
  function loadLevel(i){
    clearAll(); lvIdx = i;
    world = new RAPIER.World({x:0, y:-G, z:0}); world.timestep = DT;
    ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const def = LEVELS[i]; L = def.build.call(def, ctx.humanCount()); L.exit = def.exit; L.def = def;
    ctx.setSky(def.sky);
    bob = makeMe();
    for (const pl of ctx.players()) if (pl.id !== ctx.myId() && !pl.bot) remote[pl.id] = makeRemote(pl.id);
    levelT0 = ctx.clock();
    ctx.stamp(def.name, `꿈 ${i+1} / ${LEVELS.length}`, '#5e60ce', 2200);
  }

  // ---------- my character control ----------
  const rayDown = new RAPIER.Ray({x:0, y:0, z:0}, {x:0, y:-1, z:0});
  function control(inp, dt){
    const tb = bob.tb, p = v3(tb.translation()), lv = v3(tb.linvel()), q = tb.rotation(), quat = new THREE.Quaternion(q.x, q.y, q.z, q.w);
    const yaw = ctx.yaw(), pitch = ctx.pitch(); const camF = V(Math.sin(yaw), 0, Math.cos(yaw)), camR = V(-Math.cos(yaw), 0, Math.sin(yaw));
    // ground probe
    rayDown.origin = {x:p.x, y:p.y, z:p.z};
    const hit = world.castRay(rayDown, 1.6, true, undefined, grp(0xffff, B.WORLD | B.REMOTE), bob.tc, tb);
    bob.jumpT = Math.max(0, bob.jumpT - dt); bob.ko = Math.max(0, bob.ko - dt);
    const gd = hit ? hit.timeOfImpact : 9;
    bob.gnd = !!hit && gd < 1.32 && bob.jumpT <= 0 && bob.ko <= 0;
    const anyGrab = bob.hands.some(h => h.joint);
    // impact knockout
    const dv = lv.clone().sub(bob.pv).length(); if (dv > 13 && bob.ko <= 0){ bob.ko = 1.4; ctx.sfx(90, 0.35, 'sawtooth', 0.1, 0.4); }
    bob.pv.copy(lv);
    // move
    let mv = V().addScaledVector(camF, inp.my).addScaledVector(camR, inp.mx); if (mv.length() > 1) mv.normalize();
    if (bob.ko <= 0){
      let platV = V();
      if (bob.gnd && hit){ const pb = hit.collider.parent(); if (pb && pb.isKinematic()){ const hp = V(p.x, p.y - gd, p.z), c = v3(pb.translation()), w = v3(pb.angvel()); platV = v3(pb.linvel()).add(w.cross(hp.clone().sub(c))); } }
      const k = bob.gnd ? Math.min(1, dt*9) : anyGrab ? 0 : Math.min(1, dt*1.6);
      const tv = mv.clone().multiplyScalar(4.3).add(platV);
      lv.x += (tv.x - lv.x)*k; lv.z += (tv.z - lv.z)*k;
      if (anyGrab && !bob.gnd && mv.length() > 0.2){ // swing pumping: push along the swing direction on the input axis
        const ax = mv.clone().normalize(), along = lv.x*ax.x + lv.z*ax.z, sgn = Math.abs(along) < 0.4 ? 1 : Math.sign(along);
        lv.x += ax.x*sgn*7*mv.length()*dt; lv.z += ax.z*sgn*7*mv.length()*dt; }
      if (anyGrab && mv.length() > 0.3){ const hy = Math.max(...bob.hands.filter(h => h.joint).map(h => h.b.translation().y));
        if (p.y - 0.6 < hy + 0.15 && p.y > hy - 0.5){ lv.x += mv.x*4*dt; lv.y += 14*dt; lv.z += mv.z*4*dt; } }
      if (bob.gnd){ // ride-height spring
        const err = 1.15 - gd; lv.y += (err*14 - lv.y + platV.y)*Math.min(1, dt*14);
        const pb = hit.collider.parent(); if (pb && pb.isDynamic()) pb.applyImpulseAtPoint({x:0, y:-62*G*dt*0.8, z:0}, {x:p.x, y:p.y - gd, z:p.z}, true);
        if (inp.jump){ lv.y = 7.2 + Math.max(0, platV.y); bob.jumpT = 0.25; bob.gnd = false; ctx.sfx(330, 0.12, 'triangle', 0.06, 1.6); }
      } else if (inp.jump && anyGrab){ /* no jump while hanging */ }
      tb.setLinvel(lv, true);
      // facing: camera when arms raised, else movement
      const armsUp = inp.gl || inp.gr; if (armsUp) bob.face = yaw; else if (mv.length() > 0.2) bob.face = Math.atan2(mv.x, mv.z);
      const qd = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), bob.face);
      const lean = V(lv.x, 0, lv.z).multiplyScalar(0.03); const tilt = new THREE.Quaternion().setFromAxisAngle(V(lean.z, 0, -lean.x).normalize(), Math.min(0.22, lean.length())); if (lean.length() > 0.01) qd.premultiply(tilt);
      const qe = qd.clone().multiply(quat.clone().invert()); if (qe.w < 0){ qe.x*=-1; qe.y*=-1; qe.z*=-1; qe.w*=-1; }
      const ang = 2*Math.acos(clamp(qe.w, -1, 1)), s = Math.sqrt(1 - qe.w*qe.w) || 1, kp = bob.gnd ? 16 : anyGrab ? 5 : 8;
      const ta = V(qe.x/s, qe.y/s, qe.z/s).multiplyScalar(ang*kp), av = v3(tb.angvel());
      av.lerp(ta, Math.min(1, dt*(bob.gnd ? 22 : 8))); tb.setAngvel(av, true);
    }
    // arms
    const ap = inp.ap != null ? inp.ap : clamp((0.35 - pitch)*1.9, -1.35, 1.55);
    const armYaw = (inp.gl || inp.gr) ? yaw : bob.face;
    const dir = V(Math.sin(armYaw)*Math.cos(ap), Math.sin(ap), Math.cos(armYaw)*Math.cos(ap));
    bob.hands.forEach((h, i) => {
      const want = (i === 0 ? inp.gl : inp.gr) && bob.ko <= 0;
      const sh = SH[i].clone().applyQuaternion(quat).add(p), hp = v3(h.b.translation()), hv = v3(h.b.linvel());
      const side = V(-SH[i].x*0.62, 0, 0).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), armYaw));
      const reach = 0.78 + Math.max(0, -ap - 0.4)*0.22;
      const tgt = want ? sh.clone().addScaledVector(dir, reach).add(side) : sh.clone().add(V(i ? -0.08 : 0.08, -0.72, 0.06).applyQuaternion(quat));
      const K = want ? 2600 : 260, C = want ? 120 : 18, Fmax = want ? 1500 : 260;
      const F = tgt.clone().sub(hp).multiplyScalar(K).sub(hv.clone().sub(lv).multiplyScalar(C)); if (F.length() > Fmax) F.setLength(Fmax);
      const I = F.multiplyScalar(dt);
      h.b.applyImpulse(I, true); tb.applyImpulseAtPoint({x:-I.x, y:-I.y, z:-I.z}, sh, true);
      // grab / release
      if (want && !h.joint){
        const pr = world.projectPoint(hp, true, undefined, grp(0xffff, B.WORLD | B.REMOTE), null, null, c => { const pb = c.parent(); return pb !== tb && pb !== h.b && !bob.hands.some(o => o.b === pb); });
        if (pr && pr.point && hp.distanceTo(v3(pr.point)) < 0.25){
          const ob = pr.collider.parent(), wp = v3(pr.point), t = ob.translation(), r = ob.rotation();
          const local = wp.clone().sub(v3(t)).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w).invert());
          const hl = wp.clone().sub(hp); // hand-local anchor (hand doesn't rotate much; keep small)
          h.joint = world.createImpulseJoint(RAPIER.JointData.spherical({x:hl.x*0.5, y:hl.y*0.5, z:hl.z*0.5}, {x:local.x, y:local.y, z:local.z}), h.b, ob, true);
          h.obj = ob; ctx.sfx(220 + i*60, 0.06, 'triangle', 0.05);
          const pid = propOf(ob); if (pid) claim(pid);
        }
      } else if (!want && h.joint){ world.removeImpulseJoint(h.joint, true); h.joint = null; const pid = propOf(h.obj); if (pid && props[pid]) props[pid].relT = ctx.now(); h.obj = null; }
    });
    // void / checkpoints
    if (p.y < L.voidY){ if (L.exit && inZone(L.exit, {x:p.x, y:L.exit.y1 + 1, z:p.z})) {} else respawn(); }
    for (let i=0;i<cps.length;i++) if (i > bob.cp && inZone(cps[i].zn, p)){ bob.cp = i; ctx.toast('체크포인트!', 900); ctx.sfx(660, 0.15, 'triangle', 0.06); }
    if (L.exit && !exitSent && inZone(L.exit, p)){ exitSent = true; ctx.stamp('출구!', '다음 꿈으로…', '#5e60ce', 1500); if (amHost()) onExit(ctx.myId()); else ctx.send({t:'Fx', id:ctx.myId()}); }
  }
  function respawn(){
    for (const h of bob.hands) if (h.joint){ world.removeImpulseJoint(h.joint, true); h.joint = null; }
    const at = cps[bob.cp] ? cps[bob.cp].at : L.spawn, o = V((ctx.myIdx() - 1.5)*0.9, 6, 0);
    bob.tb.setTranslation({x:at.x + o.x, y:at.y + o.y, z:at.z}, true); bob.tb.setLinvel({x:0, y:-2, z:0}, true); bob.tb.setAngvel({x:0, y:0, z:0}, true);
    bob.hands.forEach((h, i) => { h.b.setTranslation({x:at.x + o.x + (i ? 0.4 : -0.4), y:at.y + o.y - 0.3, z:at.z}, true); h.b.setLinvel({x:0, y:0, z:0}, true); });
    bob.pv.set(0, -2, 0); ctx.sfx(120, 0.4, 'sine', 0.08, 2.5);
  }
  const propOf = body => { for (const id in props) if (props[id].body === body) return id; return null; };

  // ---------- ownership / net ----------
  function claim(pid){
    const pr = props[pid]; if (!pr) return;
    const list = Object.values(props).filter(o => o.grp === pr.grp);
    if (list.every(o => o.owner === ctx.myId())) return;
    for (const o of list) setOwner(o, ctx.myId());
    ctx.send({t:'Fo', ids:list.map(o => o.id), o:ctx.myId()});
  }
  function setOwner(o, who, st){
    o.owner = who; const mine = who === ctx.myId();
    o.body.setBodyType(mine ? RAPIER.RigidBodyType.Dynamic : RAPIER.RigidBodyType.KinematicPositionBased, true);
    if (mine && st){ o.body.setTranslation({x:st[1], y:st[2], z:st[3]}, true); o.body.setRotation({x:st[4], y:st[5], z:st[6], w:st[7]}, true); o.body.setLinvel({x:st[8], y:st[9], z:st[10]}, true); }
    if (!mine){ const t = o.body.translation(), r = o.body.rotation(); o.tgt = [o.id, t.x, t.y, t.z, r.x, r.y, r.z, r.w, 0, 0, 0]; }
  }
  const pstate = o => { const t = o.body.translation(), r = o.body.rotation(), v = o.body.linvel(); return [o.id, +t.x.toFixed(3), +t.y.toFixed(3), +t.z.toFixed(3), +r.x.toFixed(4), +r.y.toFixed(4), +r.z.toFixed(4), +r.w.toFixed(4), +v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; };
  function netTick(dt){
    if (ctx.solo()) return;
    netT -= dt; if (netT > 0) return; netT = 1/15;
    const p = bob.tb.translation(), q = bob.tb.rotation(), v = bob.tb.linvel(), hl = bob.hands[0].b.translation(), hr = bob.hands[1].b.translation();
    const f = n => +n.toFixed(3);
    ctx.send({t:'Fs', id:ctx.myId(), lv:lvIdx, b:[f(p.x), f(p.y), f(p.z), f(q.x), f(q.y), f(q.z), f(q.w)], v:[f(v.x), f(v.y), f(v.z)], h:[f(hl.x), f(hl.y), f(hl.z), f(hr.x), f(hr.y), f(hr.z)], k:bob.ko > 0 ? 1 : 0, g:bob.gnd ? 1 : 0});
    const mine = Object.values(props).filter(o => o.owner === ctx.myId() && !o.body.isSleeping());
    if (mine.length) ctx.send({t:'Fp', lv:lvIdx, p:mine.map(pstate)});
    // give props back to host when released & settled
    if (!amHost()){ const back = Object.values(props).filter(o => o.owner === ctx.myId() && o.relT && ctx.now() - o.relT > 1.5 && !bob.hands.some(h => h.obj === o.body) && !Object.values(props).some(x => x.grp === o.grp && bob.hands.some(h => h.obj === x.body)));
      if (back.length){ for (const o of back){ o.relT = 0; } const grpIds = new Set(back.map(o => o.grp)); const list = Object.values(props).filter(o => grpIds.has(o.grp));
        ctx.send({t:'Fo', ids:list.map(o => o.id), o:hostId(), st:list.map(pstate)}); for (const o of list) setOwner(o, hostId()); } }
    stateT -= 1/15; if (amHost() && stateT <= 0){ stateT = 1; ctx.send({t:'Fd', lv:lvIdx, s:doorsState}); }
  }
  function onMsg(m, from){
    if (!world) return;
    if (m.lv !== undefined && m.lv !== lvIdx && m.t !== 'Fl') return;
    if (m.t === 'Fs'){ let r = remote[m.id]; if (!r){ if (m.id === ctx.myId()) return; r = remote[m.id] = makeRemote(m.id); } r.tgt = m; }
    else if (m.t === 'Fp'){ for (const s of m.p){ const o = props[s[0]]; if (o && o.owner !== ctx.myId()) o.tgt = s; } }
    else if (m.t === 'Fo'){ const st = m.st || []; m.ids.forEach((id, i) => { const o = props[id]; if (o) setOwner(o, m.o, st[i]); }); }
    else if (m.t === 'Fd'){ if (!amHost()) Object.assign(doorsState, m.s); }
    else if (m.t === 'Fx'){ if (amHost()) onExit(m.id); }
    else if (m.t === 'Fl'){ if (m.lv >= LEVELS.length) return; loadLevel(m.lv); }
  }
  function onExit(id){
    ctx.feed(`${ctx.name(id)} 출구 통과!`);
    if (clearT === null){ clearT = ctx.now() + (ctx.humanCount() > 1 ? 6 : 1.5); ctx.send({t:'Fc', at:6}); if (ctx.humanCount() > 1) ctx.toast('6초 뒤 다음 꿈으로!', 2000); }
  }

  // ---------- mechanisms (host decides states; everyone animates) ----------
  const shapeCache = {};
  function mechTick(dt, T){
    if (amHost()){
      for (const m of mechs){
        if (m.type === 'plate'){ let n = 0; const seen = new Set();
          const sh = shapeCache[m.id] || (shapeCache[m.id] = new RAPIER.Cuboid(m.sx/2, 0.35, m.sz/2));
          world.intersectionsWithShape({x:m.x, y:m.y + 0.4, z:m.z}, {x:0, y:0, z:0, w:1}, sh, c => { const pb = c.parent(); if (pb && pb !== ground && !pb.isFixed() && !seen.has(pb.handle)){ seen.add(pb.handle); if (!bob.hands.some(h => h.b === pb) && !Object.values(remote).some(r => r.hb.includes(pb))) n++; } return true; });
          m.n = n; doorsState[m.id] = n >= m.need ? 1 : 0; }
        if (m.type === 'leverDoor'){ const a = leverAngle(m.lever); if (Math.abs(a) > 0.7) doorsState[m.door] = 1; else if (!m.latch) doorsState[m.door] = 0; }
        if (m.type === 'leverGate'){ doorsState[m.door] = m.levers.every(l => Math.abs(leverAngle(l)) > 0.6) ? 1 : 0; }
      }
      // plate-driven doors in level 1
      if ('p1' in doorsState) doorsState.door1 = doorsState.p1;
    }
    for (const m of mechs){
      if (m.type === 'plate'){ const on = (doorsState[m.id] || 0) > 0; m.m.position.y = m.y + (on ? 0.0 : 0.06); m.m.material = clay(on ? '#80ed99' : PAL.plate, {emissive:on ? '#2d6a4f' : '#7a5c00', emissiveIntensity:0.3});
        if (amHost() && m.shown !== m.n){ m.shown = m.n; } }
      if (m.type === 'slide' || m.type === 'draw'){ const want = doorsState[m.id] || 0; m.cur += clamp(want - m.cur, -dt*0.8, dt*0.8);
        if (m.type === 'slide'){ const y = m.base.y + m.cur*m.dy; m.body.setNextKinematicTranslation({x:m.base.x, y, z:m.base.z}); m.g.position.set(m.base.x, y, m.base.z); }
        else { const a = (1 - m.cur)*(-Math.PI/2); const qq = eul(a, 0, 0); const off = V(0, 0, -2.5).applyQuaternion(qq); const c = m.hinge.clone().add(off);
          m.body.setNextKinematicTranslation(c); m.body.setNextKinematicRotation(qq); m.g.position.copy(c); m.g.quaternion.copy(qq); } }
      if (m.type === 'spin'){ const qq = eul(0, T*m.w, 0); m.body.setNextKinematicTranslation(m.c); m.body.setNextKinematicRotation(qq); m.g.position.copy(m.c); m.g.quaternion.copy(qq); }
    }
  }
  function leverAngle(l){ const r = l.body.rotation(); return 2*Math.atan2(r.x, r.w); }

  // ---------- frame ----------
  let acc = 0;
  function frame(dt, inp){
    if (!world || !bob) return;
    const T = ctx.clock(); if (t0 === null) t0 = T;
    // remote proxies
    for (const r of Object.values(remote)){
      const m = r.tgt; if (!m) continue; const k = Math.min(1, dt*14);
      r.p.lerp(V(m.b[0] + m.v[0]*0.06, m.b[1] + m.v[1]*0.06, m.b[2] + m.v[2]*0.06), k); r.q.slerp(new THREE.Quaternion(m.b[3], m.b[4], m.b[5], m.b[6]), k);
      r.h[0].lerp(V(m.h[0], m.h[1], m.h[2]), k); r.h[1].lerp(V(m.h[3], m.h[4], m.h[5]), k); r.v.set(...m.v); r.ko = !!m.k; r.gnd = !!m.g;
      r.tb.setNextKinematicTranslation(r.p); r.tb.setNextKinematicRotation(r.q); r.hb[0].setNextKinematicTranslation(r.h[0]); r.hb[1].setNextKinematicTranslation(r.h[1]);
    }
    for (const o of Object.values(props)) if (o.owner !== ctx.myId() && o.tgt){ const s = o.tgt, t = o.body.translation(), k = Math.min(1, dt*15);
      const np = V(t.x, t.y, t.z).lerp(V(s[1] + s[8]*0.05, s[2] + s[9]*0.05, s[3] + s[10]*0.05), k); const r = o.body.rotation(), nq = new THREE.Quaternion(r.x, r.y, r.z, r.w).slerp(new THREE.Quaternion(s[4], s[5], s[6], s[7]), k);
      o.body.setNextKinematicTranslation(np); o.body.setNextKinematicRotation(nq); }
    acc += dt; let n = 0;
    while (acc >= DT && n < 4){ control(inp, DT); inp.jump = false; mechTick(DT, T); world.step(); acc -= DT; n++; }
    netTick(dt);
    if (amHost() && clearT !== null && ctx.now() >= clearT){ clearT = null; const nx = lvIdx + 1;
      if (nx >= LEVELS.length){ ctx.finish(ctx.clock() - t0); }
      else { ctx.send({t:'Fl', lv:nx}); loadLevel(nx); } }
    // visuals
    for (const o of Object.values(props)){ const t = o.body.translation(), r = o.body.rotation(); o.g.position.set(t.x, t.y, t.z); o.g.quaternion.set(r.x, r.y, r.z, r.w); }
    const t = bob.tb.translation(), q = bob.tb.rotation();
    poseBob(bob.vis, v3(t), new THREE.Quaternion(q.x, q.y, q.z, q.w), bob.hands.map(h => v3(h.b.translation())), v3(bob.tb.linvel()), bob.gnd, bob.ko > 0, dt);
    bob.hands.forEach((h, i) => bob.vis.hands[i].scale.setScalar(h.joint ? 1.25 : 1));
    for (const r of Object.values(remote)) poseBob(r.vis, r.p, r.q, r.h, r.v, r.gnd, r.ko, dt);
    for (const m of mechs) if (m.type === 'plate' && m.lab){ const n = amHost() ? m.n : null; const txt = n === null ? ((doorsState[m.id] ? '✓' : '') || `?/${m.need}`) : `${n}/${m.need}`; if (m.lt !== txt){ m.lt = txt; root.remove(m.lab); m.lab = ctx.labelSprite(txt, '#fff', 'rgba(0,0,0,.55)', 256, 1.1); m.lab.position.set(m.x, m.y + 1.1, m.z); root.add(m.lab); meshes.push(m.lab); } }
    // HUD
    const grabN = bob.hands.filter(h => h.joint).length;
    ctx.hud(`${L.def.name}<small>꿈 ${lvIdx+1}/${LEVELS.length} · 체크포인트 ${bob.cp+1}/${cps.length}</small>`, `협동 퍼즐 · ${ctx.fmt(T - t0)}`, `${inp.gl ? '✋' : '·'} 왼손 ${bob.hands[0].joint ? '잡음' : ''} · 오른손 ${bob.hands[1].joint ? '잡음' : ''} ${inp.gr ? '✋' : '·'}${bob.ko > 0 ? ' · 기절!' : ''}`);
  }
  function start(){ t0 = null; loadLevel(0); }
  function stop(){ clearAll(); }
  const camTarget = () => { if (!bob) return null; const t = bob.tb.translation(); return {x:t.x, y:t.y - 0.3, z:t.z}; };
  return {start, stop, frame, onMsg, camTarget, get level(){ return lvIdx; }, get bob(){ return bob; }, get props(){ return props; }, get doors(){ return doorsState; }, get world(){ return world; }, levels:LEVELS.length, loadLevel};
}
