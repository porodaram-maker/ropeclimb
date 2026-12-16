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
  const clay = (c, o={}) => { const k = c + JSON.stringify(o); if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial(Object.assign({color:c, roughness:0.82, metalness:0}, o)); return matCache[k]; };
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
    const m = addMesh(ctx.rbox(sx, sy, sz), clay(col), V(x, y, z), q, null); rt(m);
    return {c, m};
  }
  function propBox(id, x, y, z, sx, sy, sz, col, dens=25, o={}){
    const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(eul(o.rx, o.ry, o.rz)).setLinearDamping(0.1).setAngularDamping(0.4).setCcdEnabled(true);
    const body = world.createRigidBody(bd);
    world.createCollider(RAPIER.ColliderDesc.cuboid(sx/2, sy/2, sz/2).setDensity(dens).setFriction(0.8).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const g = new THREE.Group(); root.add(g); meshes.push(g);
    const m = new THREE.Mesh(ctx.rbox(sx, sy, sz), clay(col)); m.castShadow = m.receiveShadow = true; g.add(m);
    if (o.crate){ const e = clay('#c77d43'); for (const [a, b, c2] of [[sx+0.02, 0.08, 0.08], [0.08, sy+0.02, 0.08]]) for (const sgn of [-1, 1]){ const s = new THREE.Mesh(boxG, e); s.scale.set(a, b, sz + 0.02); s.position.set(a < 0.5 ? sgn*(sx/2 - 0.04) : 0, b < 0.5 ? sgn*(sy/2 - 0.04) : 0, 0); g.add(s); } }
    return addProp(id, body, g, o);
  }
  function addProp(id, body, g, o={}){ const p = {id, body, g, owner:hostId(), tgt:null, grp:o.grp || id, relT:0, held:0}; props[id] = p; rt(...g.children.filter(c => c.isMesh)); return p; }
  function kin(id, x, y, z, sx, sy, sz, col){ // kinematic box mechanism
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(sx/2, sy/2, sz/2).setFriction(0.9).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const g = new THREE.Group(); root.add(g); meshes.push(g); const m = new THREE.Mesh(ctx.rbox(sx, sy, sz), clay(col)); m.castShadow = m.receiveShadow = true; g.add(m); rt(m);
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
  let LVTHEME = {};
  function scenery(cx, cz, n){ const dg = new THREE.Group(); root.add(dg); meshes.push(dg); for (let i=0;i<n;i++){ const a = i/n*Math.PI*2 + 0.4, d = 34 + (i*37 % 23); ctx.floatIsland(dg, cx + Math.cos(a)*d, -6 + (i*13 % 17), cz + Math.sin(a)*d*1.2, 5 + (i*7 % 9), '#a7c957', LVTHEME, i*19 + 7); } }
  function clouds(n, cx, cz, spread){ scenery(cx, cz, 9); const cm = new THREE.MeshStandardMaterial({color:'#ffffff', roughness:1, flatShading:true, transparent:true, opacity:0.92});
    for (let i=0;i<n;i++){ const g = new THREE.Group(); const k = 2 + Math.random()*4; for (let j=0;j<5;j++){ const s = new THREE.Mesh(new THREE.IcosahedronGeometry(k*(0.5 + Math.random()*0.5), 1), cm); s.position.set((j-2)*k*0.7, Math.random()*k*0.3, Math.random()*k*0.4); g.add(s); }
      const sx = (Math.random() < 0.5 ? -1 : 1)*(18 + Math.random()*spread*0.5); g.position.set(cx + sx, -22 + Math.random()*16, cz + (Math.random()-0.5)*spread); root.add(g); meshes.push(g); } }
  function island(x, z, sx, sz, top, col){ // floating island: slab + rocky underside + scenery
    S(x, top - 0.5, z, sx, 1, sz, col);
    { const dg = new THREE.Group(); root.add(dg); meshes.push(dg); ctx.decorate(dg, x, z, sx, sz, top, Object.assign({edgeTrees:true}, LVTHEME), Math.floor(x*7 + z*13 + 99), 0.55, 0); }
    const m = addMesh(new THREE.ConeGeometry(Math.max(sx, sz)*0.62, Math.max(sx, sz)*0.9, 7), clay('#b5a397'), V(x, top - 1 - Math.max(sx, sz)*0.45, z), eul(Math.PI, 0, 0)); m.castShadow = false;
  }

  // ---------- co-op mechanisms ----------
  function door(id, x, y, z, sx, sy, sz, cond, o={}){ const d = kin(id, x, y, z, sx, sy, sz, o.col || PAL.door); d.type = 'slide'; d.dy = o.dy ?? sy + 0.2; d.cond = cond; d.latch = !!o.latch; mechs.push(d); return d; }
  function swing(id, hinge, len, a0, a1, cond, o={}){ // plank rotating about X at hinge, extends toward -z (dirZ=-1) or +z
    const dz = o.dirZ ?? -1; const b = kin(id, hinge.x, hinge.y, hinge.z + dz*len/2, o.w || 3.2, 0.35, len, o.col || PAL.bridge);
    b.type = 'draw'; b.hinge = hinge; b.len = len; b.a0 = a0; b.a1 = a1; b.dirZ = dz; b.cond = cond; b.latch = o.latch ?? true; mechs.push(b); return b; }
  function seesaw(id, x, y, z, L){ // plank along z, pivots about X; y = pivot top
    S(x, y - 0.6, z, 0.8, 1.2, 0.8, PAL.metal, {noTrim:true});
    const m = kin(id, x, y + 0.15, z, 2.4, 0.3, L*2, '#f4a261'); m.type = 'seesaw'; m.c = V(x, y + 0.15, z); m.L = L; m.th = 0; m.w = 0; m.val = 0; m.on = {};
    const stripe = new THREE.Mesh(boxG, clay('#e76f51')); stripe.scale.set(2.42, 0.32, 0.5); m.g.add(stripe); mechs.push(m); return m; }
  function elevator(id, a, b, base, range){ // two linked platforms (counterweight); a/b = [x,z]
    const mk = (k, p) => { const e = kin(`${id}${k}`, p[0], base - 0.2, p[1], 3, 0.4, 3, k === 'A' ? '#ffb703' : '#8ecae6'); return e; };
    const m = {type:'elev', id, A:mk('A', a), B:mk('B', b), base, range, val:0, a, b, wA:0, wB:0};
    for (const [k, p] of [['A', a], ['B', b]]){ const lab = ctx.labelSprite(k === 'A' ? '⬇ 무거운 쪽' : '⬆', '#fff', 'rgba(0,0,0,.5)', 256, 1.2); lab.position.set(p[0], base + 2.2, p[1]); root.add(lab); meshes.push(lab); m['lab' + k] = lab; }
    S(a[0], base + 9, a[1], 0.4, 0.4, 0.4, PAL.metal, {noTrim:true}); S(b[0], base + 9, b[1], 0.4, 0.4, 0.4, PAL.metal, {noTrim:true}); S((a[0] + b[0])/2, base + 9.1, (a[1] + b[1])/2, Math.abs(a[0] - b[0]) + 0.4, 0.2, Math.abs(a[1] - b[1]) + 0.4, PAL.metal, {noTrim:true});
    for (const k of ['A', 'B']){ const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), clay('#555')); root.add(c); meshes.push(c); m['cab' + k] = c; }
    mechs.push(m); return m; }
  function crane(id, x, railY, z1, z2, hookY){
    S(x, railY, (z1 + z2)/2, 0.5, 0.4, Math.abs(z2 - z1) + 2, '#ffd166', {noTrim:true});
    for (const z of [z1 - 0.8, z2 + 0.8]) S(x, (railY - 14)/2, z, 0.5, railY + 14, 0.5, '#ffd166', {noTrim:true});
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, hookY, z1));
    world.createCollider(RAPIER.ColliderDesc.ball(0.32).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.08, 0.5).setTranslation(0, -0.45, 0).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const g = new THREE.Group(); root.add(g); meshes.push(g);
    const hk = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), clay('#e63946')); g.add(hk); const bar = new THREE.Mesh(boxG, clay('#adb5bd')); bar.scale.set(1, 0.16, 1); bar.position.y = -0.45; g.add(bar); rt(hk, bar);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 6), clay('#333')); root.add(cab); meshes.push(cab);
    const m = {type:'crane', id, x, railY, z1, z2, hookY, body, g, cab, val:0}; mechs.push(m); return m; }
  function ball(id, x, y, z, r){ const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.2).setAngularDamping(0.3).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(12).setFriction(0.9).setRestitution(0.2).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const g = new THREE.Group(); root.add(g); meshes.push(g); const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), clay('#ef476f')); m.castShadow = true; g.add(m);
    const st = new THREE.Mesh(new THREE.TorusGeometry(r*1.001, r*0.12, 6, 30), clay('#ffffff')); g.add(st); return addProp(id, body, g); }
  function ship(id, x, y, z, ph){ // rocking pirate ship (kinematic): deck + rails + mast with steps + crow's nest
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    const g = new THREE.Group(); root.add(g); meshes.push(g);
    const part = (cx, cy, cz, sx, sy, sz, col) => { world.createCollider(RAPIER.ColliderDesc.cuboid(sx/2, sy/2, sz/2).setTranslation(cx, cy, cz).setFriction(1).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
      const m = new THREE.Mesh(ctx.rbox(sx, sy, sz), clay(col)); m.position.set(cx, cy, cz); m.castShadow = m.receiveShadow = true; g.add(m); rt(m); return m; };
    part(0, -0.25, 0, 7, 0.5, 16, '#c8a27a'); part(0, -1.3, 0, 6, 1.6, 15, '#7f5539'); part(0, -2.3, 0, 4.4, 0.8, 12, '#6b4226');
    part(-3.6, 0.35, 0, 0.3, 0.7, 16, '#9c6644'); part(3.6, 0.35, 0, 0.3, 0.7, 16, '#9c6644'); part(0, 0.35, -8.1, 7.4, 0.7, 0.3, '#9c6644');
    part(0, 1.2, 7.3, 4, 2, 1.6, '#9c6644');
    world.createCollider(RAPIER.ColliderDesc.cylinder(3.6, 0.22).setTranslation(0, 3.6, -1).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 7.2, 10), clay('#6b4226')); mast.position.set(0, 3.6, -1); mast.castShadow = true; g.add(mast); rt(mast);
    for (let i=0;i<5;i++) part(i % 2 ? 0.45 : -0.45, 0.9 + i*1.15, -1, 0.6, 0.18, 0.5, '#b08968');
    part(0, 6.6, -1, 2.4, 0.2, 2.4, '#b08968');
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.4, 6, 4), clay('#fff8e7', {side:THREE.DoubleSide})); sail.position.set(0, 4.4, -0.75); g.add(sail);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6), clay('#222', {side:THREE.DoubleSide})); flag.position.set(0.5, 7.6, -1); g.add(flag);
    const m = {type:'rock', id, body, g, c:V(x, y, z), per:6.5, amp:0.09, ph}; mechs.push(m); return m; }
  function cannon(id, x, y, z, ry, target, flight, lev){
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; root.add(g); meshes.push(g);
    const brl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 2.6, 18, 1, true), clay('#2b2d42', {side:THREE.DoubleSide, metalness:0.4, roughness:0.4})); brl.rotation.x = Math.PI/2 - 0.6; brl.position.set(0, 1.1, 0.4); g.add(brl);
    for (const sx of [-1, 1]){ const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.25, 16), clay('#7f5539')); wh.rotation.z = Math.PI/2; wh.position.set(sx*1.25, 0.7, -0.2); g.add(wh); }
    S(x, y + 0.1, z, 2.4, 0.2, 2.4, '#495057', {noTrim:true});
    const m = {type:'cannon', id, mouth:V(x, y + 1.0, z), target, flight, lever:lev}; mechs.push(m); return m; }
  function floatRock(id, x, y, z, sx, sz, per, amp, ph, ax){ const k = kin(id, x, y, z, sx, 0.8, sz, '#adb5bd'); k.type = 'float'; k.c = V(x, y, z); k.per = per; k.amp = amp; k.ph = ph; k.ax = ax; mechs.push(k);
    const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(Math.min(sx, sz)*0.55, 0), clay('#6c757d')); cr.scale.y = 0.6; cr.position.y = -0.7; k.g.add(cr); return k; }
  function ledges(x, z, top, n, face){ // climbable step ledges up a wall face (solo route)
    for (let i=0;i<n;i++){ const y = top - (n - i)*1.25 + 0.15; S(x + (i % 2 ? 0.9 : -0.9), y, z + face*0.45, 1.8, 0.3, 0.9, PAL.wall, {noTrim:true}); } }
  const P = id => doorsState[id] > 0;

  // ---------- levels ----------
  const LEVELS = [
    {name:'구름 마당', sky:'#a9d1f5', build(N){
      island(0, 0, 12, 12, 0, PAL.floor); cps.push({zn:zone(-6,-1,-6, 6,6,6), at:V(0, 1.3, 0)});
      sign(0, 2.4, -4, N > 1 ? '친구 머리를 밟거나, 잡아서 끌어올려요' : '상자를 쓰거나 벽을 잡고 올라가요');
      propBox('c1', 3.5, 0.55, 3, 1.1, 1.1, 1.1, PAL.crate, 22, {crate:true});
      S(0, 1.15, 11, 12, 4.3, 10, PAL.floor2); // high wall 3.3
      cps.push({zn:zone(-6,3,6.2, 6,10,15.8), at:V(0, 4.6, 10)});
      // hold-door + inside lever latch
      S(-3.9, 4.6, 16.25, 4.2, 2.6, 0.5, PAL.wall); S(3.9, 4.6, 16.25, 4.2, 2.6, 0.5, PAL.wall); S(0, 5.6, 16.25, 3.6, 0.6, 0.5, PAL.wall);
      plate('p1', -4, 3.3, 12.5, 1); propBox('c2', 4, 3.9, 12, 1.1, 1.1, 1.1, PAL.crate2, 22, {crate:true});
      door('d1', 0, 4.6, 16.25, 3.5, 2.6, 0.4, () => P('p1') || P('l1on'));
      S(0, 1.15, 21.25, 12, 4.3, 9.5, PAL.floor); cps.push({zn:zone(-6,3,16.6, 6,10,26), at:V(0, 4.6, 19)});
      const l1 = lever('l1', 3.5, 3.3, 18.5); mechs.push({type:'leverFlag', id:'l1on', lever:l1, latch:true});
      sign(0, 6.2, 14.5, '한 명이 발판을 밟고 버티면 문이 열려요');
      // seesaw pit + high ledge
      S(0, -0.25, 31, 12, 0.5, 10, PAL.floor2); cps.push({zn:zone(-6,-1,26, 6,3,36), at:V(0, 1.5, 28.5)});
      seesaw('ss1', 0, 1.0, 31.2, 3.4);
      S(0, 3.25, 41, 12, 7.5, 10, PAL.wall2); // top 7
      ledges(5, 36, 7, 5, -1);
      sign(-2.5, 5.4, 27.4, '높은 곳에서 시소에 뛰어내리면 반대편 친구가 날아가요');
      cps.push({zn:zone(-6,6.8,36, 6,14,46), at:V(0, 8.3, 40)});
      const l2 = lever('l2', -4, 7, 38.5); mechs.push({type:'leverFlag', id:'l2on', lever:l2, latch:true});
      swing('ramp1', V(-3, 7, 36), 10, Math.PI*0.45, -0.68, () => P('l2on'), {w:2.4, col:'#cdb4db'});
      S(0, 6.75, 49, 12, 0.5, 6, PAL.floor);
      exitPortal(0, 5, 55.5); this.exit = zone(-3, -12, 53, 3, 5.2, 58);
      clouds(14, 0, 25, 90);
      return {spawn:V(0, 1.3, -2), voidY:-14};
    }},
    {name:'바람개비 섬', deco:{leaf:['#ffafcc','#ffc8dd','#cdb4db'], grass:'#95d5b2'}, sky:'#f7c6d9', build(N){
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
    {name:'공사장', deco:{kind:'pine', leaf:['#6a994e','#a7c957'], grass:'#a3b18a'}, sky:'#ffd6a5', build(N){
      island(0, 0, 14, 12, 0, PAL.floor); cps.push({zn:zone(-7,-1,-6, 7,6,6), at:V(0, 1.3, -2)});
      // counterweight elevator: A goes down when heavier, B rises to the ledge
      elevator('el', [-8.5, 2.5], [8.5, 8.5], 0.3, 4.8);
      propBox('c7', -5.5, 0.6, -2, 1.1, 1.1, 1.1, PAL.crate, 22, {crate:true}); propBox('c8', -4, 0.6, -3.5, 1.1, 1.1, 1.1, PAL.crate2, 22, {crate:true});
      sign(0, 3.2, -1, N > 1 ? '노란 판이 더 무거우면 파란 판이 올라가요 (사람 + 상자)' : '노란 판에 상자 두 개 → 파란 판 타고 위로');
      S(0, 2.2, 10, 14, 5.8, 8, PAL.wall); // ledge top 5.1? (center 2.2, h 5.8 -> top 5.1)
      cps.push({zn:zone(-7,4.9,6, 7,12,14), at:V(0, 6.4, 9)});
      const l3 = lever('l3', 4.5, 5.1, 11.5); mechs.push({type:'leverFlag', id:'l3on', lever:l3, latch:true});
      swing('ramp3', V(-5, 5.1, 6), 9, Math.PI*0.45, -0.62, () => P('l3on'), {w:2.4, col:'#cdb4db'});
      sign(0, 7.3, 8, '위에 올라간 사람이 레버로 경사로 내려주기');
      // crane across the void
      crane('cr', 0, 10.6, 13.2, 25.8, 7.4); plate('call', -3.5, 5.1, 12.2, 1, 1.4, 1.4);
      sign(-3.5, 6.9, 12.6, '발판을 밟는 동안 갈고리가 이쪽으로 와요');
      S(0, 2.2, 30, 14, 5.8, 8, PAL.floor2); cps.push({zn:zone(-7,4.9,26, 7,12,34), at:V(0, 6.4, 29)});
      // ball into the cup -> final gate
      S(-4.5, 6.1, 30.5, 3.5, 2, 4, PAL.wall); ball('bb', -4.5, 8.2, 30.5, 0.85);
      S(0, 5.0, 33.5, 14, 0.2, 1, '#e5e5e5', {noTrim:true});
      plate('cup', 4.5, 5.1, 32.5, 1, 1.6, 1.6); S(4.5, 5.4, 33.6, 2.2, 0.6, 0.3, PAL.metal, {noTrim:true}); S(3.25, 5.4, 32.5, 0.3, 0.6, 2.2, PAL.metal, {noTrim:true}); S(5.75, 5.4, 32.5, 0.3, 0.6, 2.2, PAL.metal, {noTrim:true});
      sign(0, 7.6, 31, '빨간 공을 굴려 컵에 넣기 → 문 열림');
      S(-3.9, 6.6, 34.25, 4.2, 3, 0.5, PAL.wall); S(3.9, 8.6, 34.25, 4.2, 1, 0.5, PAL.wall); S(0, 7.7, 34.25, 3.6, 0.8, 0.5, PAL.wall);
      door('d3', 0, 6.2, 34.25, 3.5, 2.2, 0.4, () => P('cup'), {latch:true});
      S(0, 4.85, 38.5, 14, 0.5, 8, PAL.floor);
      exitPortal(0, 3, 45.5); this.exit = zone(-3, -12, 43, 3, 3.2, 48);
      clouds(14, 0, 25, 90);
      return {spawn:V(0, 1.3, -4), voidY:-14};
    }},
    {name:'장난감 성', deco:{kind:'mush', grass:'#80ed99'}, sky:'#cdb4db', build(N){
      island(0, 0, 14, 10, 0, PAL.floor); cps.push({zn:zone(-7,-1,-5, 7,6,5), at:V(0, 1.3, -2)});
      // drawbridge: two plates far apart
      plate('pa', -5.5, 0, 3, 1); plate('pb', 5.5, 0, 3, 1);
      propBox('c9', 0, 0.6, -3.5, 1.1, 1.1, 1.1, PAL.crate, 22, {crate:true});
      swing('db', V(0, 0, 5.5), 7, -Math.PI*0.45, 0, () => P('pa') && P('pb'), {dirZ:1, w:3.4, col:'#bc6c25', latch:false});
      sign(0, 2.6, 2, N > 1 ? '양쪽 발판을 동시에 밟아야 다리가 내려와요' : '한쪽은 상자로 눌러두기');
      island(0, 17.5, 14, 10, 0, PAL.floor2); cps.push({zn:zone(-7,-1,12.6, 7,6,22.4), at:V(0, 1.3, 15)});
      // castle wall + seesaw over it; inside lever opens the gate
      S(-4.6, 3, 23, 4.8, 6, 1, '#adb5bd'); S(4.6, 3, 23, 4.8, 6, 1, '#adb5bd'); S(0, 5, 23, 4.4, 2, 1, '#adb5bd');
      door('gate', 0, 2, 23, 4.3, 4, 0.6, () => P('l4on'), {col:'#6c584c', latch:true});
      seesaw('ss2', 0, 0.9, 18.2, 3.4); S(-5, 1.5, 14.8, 3, 3, 3, '#e9c46a'); S(-5, 0.75, 17.4, 2, 1.5, 2.2, '#e9c46a');
      sign(-5, 4.6, 14.8, '탑에서 시소로 점프 → 친구 발사!');
      ledges(-6.4, 22.5, 6, 4, -1);
      island(0, 30, 14, 13, 0, PAL.floor); cps.push({zn:zone(-7,-1,23.6, 7,8,36.5), at:V(0, 1.3, 27)});
      const l4 = lever('l4', 4, 0, 26.5); mechs.push({type:'leverFlag', id:'l4on', lever:l4, latch:true});
      // tower: human ladder
      S(0, 1.9, 36, 8, 3.8, 3, '#e5989b');
      propBox('c10', -4.5, 0.6, 30, 1.1, 1.1, 1.1, PAL.crate, 22, {crate:true}); propBox('c11', 4.5, 0.6, 31, 1.1, 1.1, 1.1, PAL.crate2, 22, {crate:true});
      sign(0, 5.4, 33.5, '탑 3.8m · 친구 사다리 또는 상자 쌓기');
      S(0, 3.55, 40, 8, 0.5, 5, PAL.floor); cps.push({zn:zone(-4,3.5,34.6, 4,10,42.4), at:V(0, 5.2, 39)});
      exitPortal(0, 1.8, 46); this.exit = zone(-3, -12, 43, 3, 2, 49);
      clouds(14, 0, 25, 90);
      return {spawn:V(0, 1.3, -3), voidY:-14};
    }},
    {name:'해적선', deco:{leaf:['#2d6a4f','#52b788'], grass:'#95d5b2', flower:['#ffd166','#ef476f']}, sky:'#90e0ef', build(N){
      island(0, 0, 12, 10, 0, '#e9d8a6'); cps.push({zn:zone(-6,-1,-5, 6,6,5), at:V(0, 1.3, -2)});
      S(0, 0.15, 6.5, 2.2, 0.3, 3, '#9c6644'); // gangplank
      ship('ship1', 0, 0.4, 16.5, 0);
      sign(0, 3, 3.5, '흔들리는 배에 올라타요 · 돛대 꼭대기는 전망대');
      propBox('c12', 1.8, 1.4, 14, 1, 1, 1, PAL.crate, 18, {crate:true}); propBox('c13', -1.8, 1.4, 19, 1, 1, 1, PAL.crate2, 18, {crate:true});
      cps.push({zn:zone(-4,-1,8.4, 4,10,24.6), at:V(0, 2.2, 13)});
      island(0, 30, 8, 7, 0.5, '#ccd5ae'); cps.push({zn:zone(-4,-1,26.6, 4,6,33.4), at:V(0, 1.8, 29)});
      const lf = lever('fuse', -2.8, 0.5, 28.2, {spring:true});
      cannon('can', 1.6, 0.5, 31.2, 0, V(0, 2.4, 55), 1.75, lf);
      sign(0, 3.2, 27, N > 1 ? '한 명은 레버, 한 명은 대포 안으로!' : '레버 당기고 3초 안에 대포 안으로');
      ship('ship2', 0, 0.9, 56, 1.7);
      propBox('c14', 0, 1.9, 52, 1.2, 1.2, 1.2, '#ffd166', 18, {crate:true});
      cps.push({zn:zone(-4,-1,48, 4,10,64), at:V(0, 2.8, 53)});
      S(6.6, 1.25, 56, 6, 0.25, 1.2, '#9c6644', {noTrim:true}); sign(6.6, 3, 56, '널빤지 끝에서 뛰어내리기');
      exitPortal(12.2, -1, 56); this.exit = zone(9.6, -14, 53.4, 14.8, -0.8, 58.6);
      clouds(14, 0, 35, 100);
      return {spawn:V(0, 1.3, -3), voidY:-16};
    }},
    {name:'우주 정거장', g:7, alt:0.97, deco:{kind:'crystal', leaf:['#9b5de5','#00bbf9','#00f5d4'], grass:'#adb5bd', flower:['#00f5d4'], rock:'#6c757d'}, sky:'#1d1b4f', build(N){
      island(0, 0, 12, 10, 0, '#dee2e6'); cps.push({zn:zone(-6,-1,-5, 6,6,5), at:V(0, 1.3, -2)});
      sign(0, 2.6, -3, '저중력! 점프가 아주 높아요');
      floatRock('fr1', 0, 0.5, 9, 3, 3, 4, 1.2, 0); floatRock('fr2', 2.5, 2.5, 15, 2.6, 2.6, 5, 1.5, 1.3, 1.5); floatRock('fr3', -2, 4.5, 21, 2.6, 2.6, 4.5, 1.5, 2.6, 2);
      island(0, 28, 12, 8, 6, '#ced4da'); cps.push({zn:zone(-6,5,24, 6,12,32), at:V(0, 7.3, 26)});
      // airlock: two buttons far apart, each stays lit 3 seconds
      S(-3.9, 8.2, 32.25, 4.2, 4.4, 0.5, '#6c757d'); S(3.9, 8.2, 32.25, 4.2, 4.4, 0.5, '#6c757d'); S(0, 9.7, 32.25, 3.6, 1.4, 0.5, '#6c757d');
      const pa = plate('ka', -5, 6, 25, 1, 1.3, 1.3); pa.hold = 3; const pb = plate('kb', 5, 6, 30.5, 1, 1.3, 1.3); pb.hold = 3;
      door('air', 0, 7.5, 32.25, 3.5, 3, 0.4, () => P('ka') && P('kb'), {col:'#00bbf9', latch:true});
      sign(0, 10.8, 29, '두 버튼을 3초 안에 같이 누르기');
      island(0, 37, 12, 9, 6, '#dee2e6'); cps.push({zn:zone(-6,5,32.6, 6,12,41.5), at:V(0, 7.3, 36)});
      // spinning ring of platforms up to the dock
      const sp = {type:'spin', id:'ring', body:null, g:null, c:V(0, 8.5, 47), w:0.35}; { const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 8.5, 47)); const g = new THREE.Group(); root.add(g); meshes.push(g);
        for (let i=0;i<6;i++){ const a = i/6*Math.PI*2, cx = Math.cos(a)*4.2, cz = Math.sin(a)*4.2, cy = i*0.9; world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.2, 1.1).setTranslation(cx, cy, cz).setFriction(1).setCollisionGroups(grp(B.WORLD, 0xffff)), body);
          const m = new THREE.Mesh(ctx.rbox(2.2, 0.4, 2.2), clay(i % 2 ? '#9b5de5' : '#00bbf9', {emissive:i % 2 ? '#3c096c' : '#023e8a', emissiveIntensity:0.3})); m.position.set(cx, cy, cz); m.castShadow = true; g.add(m); rt(m); }
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 6, 12), clay('#adb5bd')); hub.position.y = 2.5; g.add(hub); sp.body = body; sp.g = g; mechs.push(sp); }
      sign(0, 9.5, 41, '돌아가는 계단을 타고 위로');
      island(0, 57, 10, 8, 14, '#e9ecef'); cps.push({zn:zone(-5,13,53, 5,20,61), at:V(0, 15.3, 56)});
      exitPortal(0, 12, 64); this.exit = zone(-3, -12, 61.5, 3, 12.2, 67);
      clouds(10, 0, 30, 100);
      return {spawn:V(0, 1.3, -3), voidY:-16};
    }},
  ];

  // ---------- character (Bob) ----------
  const SH = [V(0.38, 0.22, 0.02), V(-0.38, 0.22, 0.02)]; // [left, right] (local +x is the character's left)
  function makeBobMesh(color, name, isMe, cos){
    const eq = Object.assign({}, COS.DEFAULT_EQ, cos || {}), pt = COS.paintOf(eq, null);
    const tint = pt.color ? new THREE.Color(pt.color) : new THREE.Color('#ffffff').lerp(new THREE.Color(color), 0.45);
    const skin = new THREE.MeshStandardMaterial({color:tint, roughness:pt.metal ? 0.25 : 0.75, metalness:pt.metal, emissive:pt.glow || '#000', emissiveIntensity:pt.glow ? 0.6 : 0}), capM = new THREE.MeshStandardMaterial({color, roughness:0.6});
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
    return {tb, tc, hands, vis:makeBobMesh(cl, ctx.name(ctx.myId()), true, ctx.cos(ctx.myId())), ko:0, jumpT:0, gnd:false, gBody:null, pv:V(), face:0, lastSafe:null, fallFrom:sp.y, cp:0, held:new Set(), pulls:{}};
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
    const def0 = LEVELS[i]; world = new RAPIER.World({x:0, y:-(def0.g || G), z:0}); world.timestep = DT;
    ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const def = LEVELS[i]; LVTHEME = def.deco || {}; L = def.build.call(def, ctx.humanCount()); L.exit = def.exit; L.def = def;
    ctx.setSky(def.sky, def.alt);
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
      if (bob.gnd && hit){ const pb = hit.collider.parent(); if (pb && pb.isKinematic() && !Object.values(remote).some(r => r.tb === pb || r.hb.includes(pb))){ const hp = V(p.x, p.y - gd, p.z), c = v3(pb.translation()), w = v3(pb.angvel()); platV = v3(pb.linvel()).add(w.cross(hp.clone().sub(c))); if (platV.length() > 12) platV.setLength(12); } }
      bob.flyT = Math.max(0, (bob.flyT || 0) - dt); if (bob.gnd && bob.jumpT <= 0) bob.flyT = 0;
      const k = bob.gnd ? Math.min(1, dt*9) : (anyGrab || bob.flyT > 0) ? 0 : Math.min(1, dt*1.6);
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
      // friends holding me: follow their arm target (pull up ledges, carry, human ladder)
      const held = {};
      for (const r of Object.values(remote)){ const m = r.tgt; if (!m || !m.gp) continue; m.gp.forEach((gid, k) => { if (gid !== ctx.myId()) return; const key = r.id + k, T = V(m.gt[k*3], m.gt[k*3 + 1], m.gt[k*3 + 2]);
        if (!bob.pulls[key]){ const o = p.clone().sub(r.h[k]); if (o.length() > 0.7) o.setLength(0.7); bob.pulls[key] = o; }
        held[key] = 1; const want = T.clone().add(bob.pulls[key]), vd = want.sub(p).multiplyScalar(7); if (vd.length() > 9) vd.setLength(9); lv.lerp(vd, Math.min(1, dt*7)); }); }
      for (const k in bob.pulls) if (!held[k]) delete bob.pulls[k];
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
      h.tgt = tgt;
      const K = want ? 2600 : 260, C = want ? 120 : 18, Fmax = want ? 1500 : 260;
      const F = tgt.clone().sub(hp).multiplyScalar(K).sub(hv.clone().sub(lv).multiplyScalar(C)); if (F.length() > Fmax) F.setLength(Fmax);
      const I = F.multiplyScalar(dt);
      if (bob.flyT > 0 && !want){ h.b.setLinvel(lv, true); h.b.setTranslation(tgt, true); } else { h.b.applyImpulse(I, true); tb.applyImpulseAtPoint({x:-I.x, y:-I.y, z:-I.z}, sh, true); }
      // grab / release
      if (want && !h.joint){
        const pr = world.projectPoint(hp, true, undefined, grp(0xffff, B.WORLD | B.REMOTE), null, null, c => { const pb = c.parent(); return pb !== tb && pb !== h.b && !bob.hands.some(o => o.b === pb); });
        if (pr && pr.point && hp.distanceTo(v3(pr.point)) < 0.25){
          const ob = pr.collider.parent(), wp = v3(pr.point), t = ob.translation(), r = ob.rotation();
          const local = wp.clone().sub(v3(t)).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w).invert());
          const hl = wp.clone().sub(hp); // hand-local anchor (hand doesn't rotate much; keep small)
          h.joint = world.createImpulseJoint(RAPIER.JointData.spherical({x:hl.x*0.5, y:hl.y*0.5, z:hl.z*0.5}, {x:local.x, y:local.y, z:local.z}), h.b, ob, true);
          h.obj = ob; h.pid = (Object.values(remote).find(r => r.tb === ob || r.hb.includes(ob)) || {}).id || null; ctx.sfx(220 + i*60, 0.06, 'triangle', 0.05);
          if (h.pid) ctx.toast(`${ctx.name(h.pid)} 잡았다!`, 800);
          const pid = propOf(ob); if (pid) claim(pid);
        }
      } else if (!want && h.joint){ world.removeImpulseJoint(h.joint, true); h.joint = null; h.pid = null; const pid = propOf(h.obj); if (pid && props[pid]) props[pid].relT = ctx.now(); h.obj = null; }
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
    ctx.send({t:'Fs', id:ctx.myId(), lv:lvIdx, b:[f(p.x), f(p.y), f(p.z), f(q.x), f(q.y), f(q.z), f(q.w)], v:[f(v.x), f(v.y), f(v.z)], h:[f(hl.x), f(hl.y), f(hl.z), f(hr.x), f(hr.y), f(hr.z)], k:bob.ko > 0 ? 1 : 0, g:bob.gnd ? 1 : 0, gp:bob.hands.map(h => h.joint ? h.pid : null), gt:bob.hands.flatMap(h => h.tgt ? [f(h.tgt.x), f(h.tgt.y), f(h.tgt.z)] : [0, 0, 0])});
    const mine = Object.values(props).filter(o => o.owner === ctx.myId() && !o.body.isSleeping());
    if (mine.length) ctx.send({t:'Fp', lv:lvIdx, p:mine.map(pstate)});
    // give props back to host when released & settled
    if (!amHost()){ const back = Object.values(props).filter(o => o.owner === ctx.myId() && o.relT && ctx.now() - o.relT > 1.5 && !bob.hands.some(h => h.obj === o.body) && !Object.values(props).some(x => x.grp === o.grp && bob.hands.some(h => h.obj === x.body)));
      if (back.length){ for (const o of back){ o.relT = 0; } const grpIds = new Set(back.map(o => o.grp)); const list = Object.values(props).filter(o => grpIds.has(o.grp));
        ctx.send({t:'Fo', ids:list.map(o => o.id), o:hostId(), st:list.map(pstate)}); for (const o of list) setOwner(o, hostId()); } }
  }
  function onMsg(m, from){
    if (!world) return;
    if (m.lv !== undefined && m.lv !== lvIdx && m.t !== 'Fl') return;
    if (m.t === 'Fs'){ let r = remote[m.id]; if (!r){ if (m.id === ctx.myId()) return; r = remote[m.id] = makeRemote(m.id); } r.tgt = m; }
    else if (m.t === 'Fp'){ for (const s of m.p){ const o = props[s[0]]; if (o && o.owner !== ctx.myId()) o.tgt = s; } }
    else if (m.t === 'Fo'){ const st = m.st || []; m.ids.forEach((id, i) => { const o = props[id]; if (o) setOwner(o, m.o, st[i]); }); }
    else if (m.t === 'Fd'){ if (!amHost()) Object.assign(doorsState, m.s); }
    else if (m.t === 'Fk'){ if (!amHost()) for (const mm of mechs) if (m.k[mm.id] !== undefined) mm.val = m.k[mm.id]; }
    else if (m.t === 'Fj'){ if (m.id === ctx.myId()) launch(m.vy, m.vz, m.vx); }
    else if (m.t === 'Fx'){ if (amHost()) onExit(m.id); }
    else if (m.t === 'Fl'){ if (m.lv >= LEVELS.length) return; loadLevel(m.lv); }
  }
  function onExit(id){
    ctx.feed(`${ctx.name(id)} 출구 통과!`);
    if (clearT === null){ clearT = ctx.now() + (ctx.humanCount() > 1 ? 6 : 1.5); ctx.send({t:'Fc', at:6}); if (ctx.humanCount() > 1) ctx.toast('6초 뒤 다음 꿈으로!', 2000); }
  }

  // ---------- mechanisms (host decides states; everyone animates) ----------
  const shapeCache = {};
  let kinT = 0, fdSig = '', fdT = 0;
  function bodiesOn(id, x, y, z, hx, hy, hz){ // dynamic props + players (local torso, remote proxies) overlapping a box
    const sh = shapeCache[id] || (shapeCache[id] = new RAPIER.Cuboid(hx, hy, hz)); const out = []; const seen = new Set();
    const remoteT = new Set(Object.values(remote).map(r => r.tb.handle));
    world.intersectionsWithShape({x, y, z}, {x:0, y:0, z:0, w:1}, sh, c => { const pb = c.parent(); if (!pb || seen.has(pb.handle)) return true; seen.add(pb.handle);
      if (pb === bob.tb || remoteT.has(pb.handle)) out.push({kind:'player', body:pb}); else if (pb.isDynamic() && !bob.hands.some(h => h.b === pb) && !propOf(pb)?.startsWith?.('r')) out.push({kind:'prop', body:pb});
      else if (pb.isKinematic() && propOf(pb)) out.push({kind:'prop', body:pb}); return true; });
    return out;
  }
  function playerList(){ // [{id, p:Vector3, vy}]
    const t = bob.tb.translation(), v = bob.tb.linvel(); const list = [{id:ctx.myId(), p:v3(t), vy:v.y}];
    for (const r of Object.values(remote)) if (r.tgt) list.push({id:r.id, p:r.p.clone(), vy:r.v.y});
    return list; }
  function mechTick(dt, T){
    const host = amHost();
    if (host){
      for (const m of mechs){
        if (m.type === 'plate'){ const on = bodiesOn(m.id, m.x, m.y + 0.45, m.z, m.sx/2, 0.4, m.sz/2); m.n = on.length; if (m.hold){ if (m.n >= m.need) m.last = T; doorsState[m.id] = T - (m.last ?? -99) < m.hold ? 1 : 0; } else doorsState[m.id] = m.n >= m.need ? 1 : 0; }
        if (m.type === 'leverFlag'){ if (Math.abs(leverAngle(m.lever)) > 0.6) doorsState[m.id] = 1; else if (!m.latch) doorsState[m.id] = 0; }
        if (m.type === 'leverDoor'){ const a = leverAngle(m.lever); if (Math.abs(a) > 0.7) doorsState[m.door] = 1; else if (!m.latch) doorsState[m.door] = 0; }
        if (m.type === 'leverGate'){ doorsState[m.door] = m.levers.every(l => Math.abs(leverAngle(l)) > 0.6) ? 1 : 0; }
      }
      for (const m of mechs) if (m.cond){ const v = m.cond() ? 1 : 0; if (v || !m.latch) doorsState[m.id] = Math.max(v, m.latch ? (doorsState[m.id] || 0) : 0); }
      // seesaw dynamics
      for (const m of mechs) if (m.type === 'seesaw'){
        let tau = 0; const cosT = Math.cos(m.th), sinT = Math.sin(m.th);
        for (const pl of playerList()){ const dx = pl.p.x - m.c.x, dz = pl.p.z - m.c.z; if (Math.abs(dx) > 1.4 || Math.abs(dz) > m.L + 0.3) continue;
          const surf = m.c.y + 0.15 - dz*Math.tan(m.th); const h = pl.p.y - surf; const onIt = h > 0.4 && h < 1.6;
          if (onIt){ tau += 60*G*dz*0.55; if (!m.on[pl.id] && pl.vy < -4) m.w += 60*(-pl.vy)*dz/900*2.2; }
          m.on[pl.id] = onIt; }
        for (const o of Object.values(props)){ const t = o.body.translation(), dz = t.z - m.c.z; if (Math.abs(t.x - m.c.x) < 1.3 && Math.abs(dz) < m.L && t.y - m.c.y < 1.4 && t.y > m.c.y - 0.5) tau += o.body.mass()*G*dz*0.55; }
        m.w += tau/900*dt; m.w *= Math.exp(-dt*0.9); const prevW = m.w; m.th += m.w*dt;
        const LIM = 0.36; if (Math.abs(m.th) > LIM){ m.th = Math.sign(m.th)*LIM;
          if (Math.abs(prevW) > 2.2) for (const pl of playerList()){ const dz = pl.p.z - m.c.z; if (Math.abs(pl.p.x - m.c.x) < 1.4 && Math.abs(dz) > 0.8 && Math.abs(dz) < m.L + 0.3 && m.on[pl.id]){ const up = -prevW*dz; if (up > 3){ const vy = Math.min(15, up*1.1 + 3), vz = Math.sign(dz)*1.6; if (pl.id === ctx.myId()) launch(vy, vz); else ctx.send({t:'Fj', lv:lvIdx, id:pl.id, vy, vz}); } } }
          m.w = -m.w*0.15; }
        m.val = m.th; }
      // counterweight elevator
      for (const m of mechs) if (m.type === 'elev'){
        const wOf = (p, y) => bodiesOn(m.id + p[0] + p[1], p[0], y + 0.9, p[1], 1.4, 0.8, 1.4).length;
        m.wA = wOf(m.a, m.base - m.val); m.wB = wOf(m.b, m.base + m.val);
        const tgt = clamp(m.wA - m.wB, -1, 1)*m.range; m.val += clamp(tgt - m.val, -dt*1.6, dt*1.6); }
      // cannons: lever starts a countdown, then whoever stands in the barrel flies to the target
      for (const m of mechs) if (m.type === 'cannon'){
        if (!m.armed && Math.abs(leverAngle(m.lever)) > 0.6 && T > (m.cool || 0)){ m.armed = T + 3; }
        doorsState[m.id] = m.armed ? Math.ceil(m.armed - T) : 0;
        if (m.armed && T >= m.armed){ m.armed = null; m.cool = T + 1.5; doorsState[m.id] = 0;
          for (const pl of playerList()) if (pl.p.distanceTo(m.mouth) < 1.6){ const t = m.flight, gg = (LEVELS[lvIdx].g || G); const vx = (m.target.x - pl.p.x)/t, vz = (m.target.z - pl.p.z)/t, vy = (m.target.y - pl.p.y + 0.5*gg*t*t)/t;
            if (pl.id === ctx.myId()) launch(vy, vz, vx); else ctx.send({t:'Fj', lv:lvIdx, id:pl.id, vx, vy, vz}); }
          ctx.sfx(60, 0.8, 'sawtooth', 0.2, 0.3); } }
      // crane: drifts to far end unless the call plate is pressed
      for (const m of mechs) if (m.type === 'crane'){ const span = Math.abs(m.z2 - m.z1), sp = 1.3/span; m.val = clamp(m.val + (P('call') ? -sp*1.6 : sp)*dt, 0, 1); }
    }
    // animate everything (clients use received values)
    for (const m of mechs){
      if (m.type === 'plate'){ const on = (doorsState[m.id] || 0) > 0; m.m.position.y = m.y + (on ? 0.0 : 0.06); m.m.material = clay(on ? '#80ed99' : PAL.plate, {emissive:on ? '#2d6a4f' : '#7a5c00', emissiveIntensity:0.3}); }
      if (m.type === 'slide' || m.type === 'draw'){ const want = doorsState[m.id] || 0; m.cur += clamp(want - m.cur, -dt*0.8, dt*0.8);
        if (m.type === 'slide'){ const y = m.base.y + m.cur*m.dy; m.body.setNextKinematicTranslation({x:m.base.x, y, z:m.base.z}); m.g.position.set(m.base.x, y, m.base.z); }
        else { const a0 = m.a0 ?? -Math.PI/2, a1 = m.a1 ?? 0, len = m.len || 5, dz = m.dirZ ?? -1; const a = a0 + (a1 - a0)*m.cur; const qq = eul(a, 0, 0); const off = V(0, 0, dz*len/2).applyQuaternion(qq); const c = m.hinge.clone().add(off);
          m.body.setNextKinematicTranslation(c); m.body.setNextKinematicRotation(qq); m.g.position.copy(c); m.g.quaternion.copy(qq); } }
      if (m.type === 'spin'){ const qq = eul(0, T*m.w, 0); m.body.setNextKinematicTranslation(m.c); m.body.setNextKinematicRotation(qq); m.g.position.copy(m.c); m.g.quaternion.copy(qq); }
      if (m.type === 'seesaw'){ if (!host){ m.th += clamp((m.val || 0) - m.th, -dt*4, dt*4); } const qq = eul(m.th, 0, 0); m.body.setNextKinematicTranslation(m.c); m.body.setNextKinematicRotation(qq); m.g.position.copy(m.c); m.g.quaternion.copy(qq); }
      if (m.type === 'elev'){ if (!host) m.cur = (m.cur ?? 0) + clamp((m.val || 0) - (m.cur ?? 0), -dt*2, dt*2); else m.cur = m.val; const v = m.cur;
        for (const [k, p, y] of [['A', m.a, m.base - 0.2 - v], ['B', m.b, m.base - 0.2 + v]]){ const e = m[k]; e.body.setNextKinematicTranslation({x:p[0], y, z:p[1]}); e.g.position.set(p[0], y, p[1]); const top = m.base + 9, cab = m['cab' + k]; cab.position.set(p[0], (y + top)/2, p[1]); cab.scale.y = top - y; m['lab' + k].position.y = y + 2.4; } }
      if (m.type === 'rock'){ const a = Math.sin(T*2*Math.PI/m.per + m.ph)*m.amp, pch = Math.sin(T*2*Math.PI/(m.per*1.3) + m.ph)*m.amp*0.4, bob2 = Math.sin(T*2*Math.PI/(m.per*0.9) + m.ph)*0.25;
        const qq = eul(pch, 0, a); const c = {x:m.c.x, y:m.c.y + bob2, z:m.c.z}; m.body.setNextKinematicTranslation(c); m.body.setNextKinematicRotation(qq); m.g.position.set(c.x, c.y, c.z); m.g.quaternion.copy(qq); }
      if (m.type === 'float'){ const y = m.c.y + Math.sin(T*2*Math.PI/m.per + m.ph)*m.amp, x = m.c.x + Math.sin(T*2*Math.PI/(m.per*1.7) + m.ph)*(m.ax || 0); m.body.setNextKinematicTranslation({x, y, z:m.c.z}); m.g.position.set(x, y, m.c.z); }
      if (m.type === 'cannon'){ const v = doorsState[m.id] || 0; if (m.shownV !== v){ m.shownV = v; if (m.lab) { root.remove(m.lab); } m.lab = ctx.labelSprite(v ? `발사 ${v}초 전!` : '대포 · 레버를 당기면 3초 뒤 발사', v ? '#fff' : '#2b2d42', v ? 'rgba(230,57,70,.9)' : 'rgba(255,255,255,.92)', 512, 3); m.lab.position.copy(m.mouth).add(V(0, 2.4, 0)); root.add(m.lab); meshes.push(m.lab); } }
      if (m.type === 'crane'){ if (!host) m.cur = (m.cur ?? 0) + clamp((m.val || 0) - (m.cur ?? 0), -dt, dt); else m.cur = m.val; const z = m.z1 + (m.z2 - m.z1)*m.cur;
        m.body.setNextKinematicTranslation({x:m.x, y:m.hookY, z}); m.g.position.set(m.x, m.hookY, z); m.cab.position.set(m.x, (m.hookY + m.railY)/2, z); m.cab.scale.y = m.railY - m.hookY; }
    }
    if (host && !ctx.solo()){
      kinT -= dt; if (kinT <= 0){ kinT = 1/15; const k = {}; for (const m of mechs) if (m.type === 'seesaw' || m.type === 'elev' || m.type === 'crane') k[m.id] = +(+m.val).toFixed(3); if (Object.keys(k).length) ctx.send({t:'Fk', lv:lvIdx, k}); }
      const sig = JSON.stringify(doorsState); fdT -= dt; if (sig !== fdSig || fdT <= 0){ fdSig = sig; fdT = 1; ctx.send({t:'Fd', lv:lvIdx, s:doorsState}); }
    }
  }
  function launch(vy, vz, vx){ const lv = bob.tb.linvel(); bob.tb.setLinvel(vx !== undefined ? {x:vx, y:vy, z:vz} : {x:lv.x, y:vy, z:lv.z + vz}, true); bob.jumpT = 0.4; bob.flyT = 3; bob.gnd = false; ctx.sfx(200, 0.5, 'sawtooth', 0.1, 4); ctx.stamp('발사!', '', '#ff6b35', 700); }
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
  return {start, stop, frame, onMsg, camTarget, get level(){ return lvIdx; }, get bob(){ return bob; }, get props(){ return props; }, get doors(){ return doorsState; }, get mechs(){ return mechs; }, get world(){ return world; }, levels:LEVELS.length, loadLevel};
}
