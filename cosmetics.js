// Cosmetics: item catalog + mesh builders shared by the climber and the physics (Bob) models.
// Anchors: head items are built around the head centre (radius ~0.27), back items around the upper back.
import * as THREE from './three.module.min.js';

export const CATS = [['hat','모자'], ['face','얼굴'], ['back','등'], ['paint','페인트'], ['ham','뿅망치']];
// price: [amount, 'c'|'g']  (c = 코인, 게임에서 획득 / g = 보석, 1등·클리어 보상 + 추후 결제)
export const ITEMS = [
  {id:'hat_none', cat:'hat', name:'기본 모자', icon:'🧢', price:[0,'c']},
  {id:'hat_santa', cat:'hat', name:'산타 모자', icon:'🎅', price:[0,'c'], tag:'겨울 한정 무료'},
  {id:'hat_party', cat:'hat', name:'고깔 모자', icon:'🥳', price:[150,'c']},
  {id:'hat_cone', cat:'hat', name:'교통콘', icon:'🚧', price:[200,'c']},
  {id:'hat_poop', cat:'hat', name:'똥 모자', icon:'💩', price:[200,'c']},
  {id:'hat_helmet', cat:'hat', name:'공사장 헬멧', icon:'⛑️', price:[250,'c']},
  {id:'hat_banana', cat:'hat', name:'바나나', icon:'🍌', price:[300,'c']},
  {id:'hat_chef', cat:'hat', name:'요리사 모자', icon:'👨‍🍳', price:[300,'c']},
  {id:'hat_bunny', cat:'hat', name:'토끼 귀', icon:'🐰', price:[350,'c']},
  {id:'hat_cat', cat:'hat', name:'고양이 귀', icon:'🐱', price:[350,'c']},
  {id:'hat_chicken', cat:'hat', name:'통닭', icon:'🍗', price:[400,'c']},
  {id:'hat_prop', cat:'hat', name:'프로펠러', icon:'🚁', price:[400,'c']},
  {id:'hat_horns', cat:'hat', name:'악마 뿔', icon:'😈', price:[450,'c']},
  {id:'hat_pirate', cat:'hat', name:'해적 모자', icon:'🏴‍☠️', price:[500,'c']},
  {id:'hat_top', cat:'hat', name:'신사 모자', icon:'🎩', price:[500,'c']},
  {id:'hat_wizard', cat:'hat', name:'마법사 모자', icon:'🧙', price:[600,'c']},
  {id:'hat_crown', cat:'hat', name:'왕관', icon:'👑', price:[800,'c']},
  {id:'hat_sprout', cat:'hat', name:'새싹', icon:'🌱', price:[120,'c']},
  {id:'hat_phones', cat:'hat', name:'헤드폰', icon:'🎧', price:[350,'c']},
  {id:'hat_cowboy', cat:'hat', name:'카우보이', icon:'🤠', price:[450,'c']},
  {id:'hat_viking', cat:'hat', name:'바이킹 투구', icon:'⚔️', price:[650,'c']},
  {id:'hat_unicorn', cat:'hat', name:'유니콘 뿔', icon:'🦄', price:[35,'g']},
  {id:'hat_frog', cat:'hat', name:'개구리 모자', icon:'🐸', price:[25,'g']},
  {id:'hat_halo', cat:'hat', name:'천사 고리', icon:'😇', price:[30,'g']},
  {id:'hat_gold', cat:'hat', name:'황금 왕관', icon:'✨', price:[60,'g']},
  {id:'face_none', cat:'face', name:'없음', icon:'🙂', price:[0,'c']},
  {id:'face_blush', cat:'face', name:'볼터치', icon:'☺️', price:[100,'c']},
  {id:'face_stache', cat:'face', name:'콧수염', icon:'🥸', price:[150,'c']},
  {id:'face_glasses', cat:'face', name:'동그란 안경', icon:'👓', price:[150,'c']},
  {id:'face_clown', cat:'face', name:'광대 코', icon:'🤡', price:[150,'c']},
  {id:'face_sun', cat:'face', name:'선글라스', icon:'🕶️', price:[200,'c']},
  {id:'face_googly', cat:'face', name:'왕눈이', icon:'👀', price:[250,'c']},
  {id:'face_ninja', cat:'face', name:'닌자 두건', icon:'🥷', price:[300,'c']},
  {id:'face_patch', cat:'face', name:'해적 안대', icon:'🏴‍☠️', price:[180,'c']},
  {id:'face_beard', cat:'face', name:'산타 수염', icon:'🧔', price:[220,'c']},
  {id:'face_star', cat:'face', name:'별 안경', icon:'🤩', price:[280,'c']},
  {id:'face_mono', cat:'face', name:'외알 안경', icon:'🧐', price:[15,'g']},
  {id:'back_none', cat:'back', name:'배낭', icon:'🎒', price:[0,'c']},
  {id:'back_leg', cat:'back', name:'닭다리', icon:'🍗', price:[200,'c']},
  {id:'back_balloon', cat:'back', name:'풍선', icon:'🎈', price:[250,'c']},
  {id:'back_shell', cat:'back', name:'거북 등껍질', icon:'🐢', price:[350,'c']},
  {id:'back_cape', cat:'back', name:'망토', icon:'🦸', price:[400,'c']},
  {id:'back_guitar', cat:'back', name:'기타', icon:'🎸', price:[500,'c']},
  {id:'back_bat', cat:'back', name:'박쥐 날개', icon:'🦇', price:[600,'c']},
  {id:'back_jet', cat:'back', name:'제트팩', icon:'🚀', price:[700,'c']},
  {id:'back_sword', cat:'back', name:'용사의 검', icon:'🗡️', price:[550,'c']},
  {id:'back_umbrella', cat:'back', name:'우산', icon:'☂️', price:[300,'c']},
  {id:'back_wings', cat:'back', name:'천사 날개', icon:'🪽', price:[40,'g']},
  {id:'paint_team', cat:'paint', name:'팀 색', icon:'🎨', price:[0,'c']},
  {id:'paint_white', cat:'paint', name:'점토 하양', icon:'⚪', price:[0,'c'], col:'#f5f1ea'},
  {id:'paint_mint', cat:'paint', name:'민트', icon:'🟢', price:[100,'c'], col:'#7ae5c4'},
  {id:'paint_lav', cat:'paint', name:'라벤더', icon:'🟣', price:[100,'c'], col:'#b8a1ff'},
  {id:'paint_banana', cat:'paint', name:'바나나', icon:'🟡', price:[100,'c'], col:'#ffe066'},
  {id:'paint_peach', cat:'paint', name:'복숭아', icon:'🍑', price:[100,'c'], col:'#ffb4a2'},
  {id:'paint_black', cat:'paint', name:'먹색', icon:'⚫', price:[150,'c'], col:'#2b2d42'},
  {id:'paint_sky', cat:'paint', name:'하늘', icon:'🔵', price:[100,'c'], col:'#8ecae6'},
  {id:'paint_rose', cat:'paint', name:'장미', icon:'🌹', price:[120,'c'], col:'#e5383b'},
  {id:'paint_neon', cat:'paint', name:'형광', icon:'💚', price:[25,'g'], col:'#70e000', glow:'#38b000'},
  {id:'paint_gold', cat:'paint', name:'금박', icon:'🥇', price:[20,'g'], col:'#e9b949', metal:0.85},
  {id:'paint_chrome', cat:'paint', name:'크롬', icon:'🪩', price:[35,'g'], col:'#d9dde3', metal:1},
  {id:'ham_none', cat:'ham', name:'기본 뿅망치', icon:'🔨', price:[0,'c']},
  {id:'ham_blue', cat:'ham', name:'파랑 뿅망치', icon:'🔵', price:[100,'c'], col:'#4cc9f0'},
  {id:'ham_leek', cat:'ham', name:'대파', icon:'🥬', price:[250,'c']},
  {id:'ham_fish', cat:'ham', name:'생선', icon:'🐟', price:[300,'c']},
  {id:'ham_lolly', cat:'ham', name:'막대사탕', icon:'🍭', price:[200,'c']},
  {id:'ham_bat', cat:'ham', name:'야구 방망이', icon:'⚾', price:[350,'c']},
  {id:'ham_gold', cat:'ham', name:'황금 뿅망치', icon:'🏆', price:[20,'g'], col:'#e9b949'},
];
export const BYID = Object.fromEntries(ITEMS.map(i => [i.id, i]));
export const DEFAULT_EQ = {hat:'hat_none', face:'face_none', back:'back_none', paint:'paint_team', ham:'ham_none'};
export const FREE = ITEMS.filter(i => i.price[0] === 0).map(i => i.id);

const M = (c, o={}) => new THREE.MeshStandardMaterial(Object.assign({color:c, roughness:0.7}, o));
const mesh = (g, m, p, r, s) => { const x = new THREE.Mesh(g, m); if (p) x.position.set(...p); if (r) x.rotation.set(...r); if (s) x.scale.set(...s); x.castShadow = true; return x; };
const grp = (...c) => { const g = new THREE.Group(); c.forEach(x => g.add(x)); return g; };

// head items: origin = head centre, +z = face forward, head radius ≈ 0.27
export function buildHead(id){
  const R = 0.27;
  switch (id){
    case 'hat_santa': return grp(mesh(new THREE.ConeGeometry(0.25, 0.5, 16), M('#e63946'), [0, R + 0.2, -0.04], [-0.35, 0, 0]), mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 20), M('#fff'), [0, R - 0.02, 0], [Math.PI/2, 0, 0]), mesh(new THREE.SphereGeometry(0.07, 8, 6), M('#fff'), [0, R + 0.42, -0.2]));
    case 'hat_party': return grp(mesh(new THREE.ConeGeometry(0.17, 0.45, 14), M('#f72585'), [0, R + 0.18, 0]), mesh(new THREE.SphereGeometry(0.06, 8, 6), M('#ffd23f'), [0, R + 0.42, 0]));
    case 'hat_cone': return grp(mesh(new THREE.ConeGeometry(0.2, 0.5, 14), M('#ff6d00'), [0, R + 0.2, 0]), mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.07, 14), M('#fff'), [0, R + 0.22, 0]), mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), M('#ff6d00'), [0, R - 0.03, 0]));
    case 'hat_poop': { const m = M('#7f5539'); return grp(mesh(new THREE.TorusGeometry(0.16, 0.08, 8, 20), m, [0, R + 0.02, 0], [Math.PI/2, 0, 0]), mesh(new THREE.TorusGeometry(0.1, 0.07, 8, 18), m, [0, R + 0.12, 0], [Math.PI/2, 0, 0]), mesh(new THREE.ConeGeometry(0.08, 0.14, 10), m, [0, R + 0.22, 0])); }
    case 'hat_helmet': return grp(mesh(new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI*2, 0, Math.PI/2), M('#ffd166', {roughness:0.4}), [0, 0.06, 0]), mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 18), M('#ffd166', {roughness:0.4}), [0, 0.07, 0.03]));
    case 'hat_banana': { const g = mesh(new THREE.TorusGeometry(0.22, 0.07, 8, 16, Math.PI*0.9), M('#ffe066'), [0, R + 0.06, 0], [0, 0, 0.2]); return grp(g, mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 6), M('#6b4a2b'), [0.22, R + 0.1, 0])); }
    case 'hat_chef': return grp(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 16), M('#fff'), [0, R + 0.06, 0]), mesh(new THREE.SphereGeometry(0.24, 14, 10), M('#fff'), [0, R + 0.24, 0], null, [1, 0.6, 1]));
    case 'hat_bunny': { const m = M('#fff'), p = M('#ffafcc'); return grp(mesh(new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), m, [-0.1, R + 0.22, 0], [0, 0, 0.15]), mesh(new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), m, [0.1, R + 0.22, 0], [0, 0, -0.15]), mesh(new THREE.CapsuleGeometry(0.03, 0.22, 4, 8), p, [-0.1, R + 0.22, 0.04], [0, 0, 0.15]), mesh(new THREE.CapsuleGeometry(0.03, 0.22, 4, 8), p, [0.1, R + 0.22, 0.04], [0, 0, -0.15])); }
    case 'hat_cat': { const m = M('#ffb703'); return grp(mesh(new THREE.ConeGeometry(0.09, 0.18, 4), m, [-0.14, R + 0.04, 0], [0, 0, 0.35]), mesh(new THREE.ConeGeometry(0.09, 0.18, 4), m, [0.14, R + 0.04, 0], [0, 0, -0.35])); }
    case 'hat_chicken': { const g = grp(mesh(new THREE.SphereGeometry(0.2, 14, 10), M('#c97c3a', {roughness:0.5}), [0, R + 0.1, 0], null, [1.2, 0.8, 1]), mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), M('#fff'), [0.24, R + 0.16, 0], [0, 0, -0.9]), mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), M('#fff'), [-0.24, R + 0.16, 0], [0, 0, 0.9])); return g; }
    case 'hat_prop': { const g = grp(mesh(new THREE.SphereGeometry(0.28, 16, 8, 0, Math.PI*2, 0, Math.PI/2), M('#4361ee'), [0, 0.04, 0]), mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), M('#333'), [0, R + 0.1, 0]));
      const bl = grp(mesh(new THREE.BoxGeometry(0.6, 0.02, 0.08), M('#ef476f'))); bl.position.y = R + 0.16; bl.userData.spin = 18; g.add(bl); return g; }
    case 'hat_horns': { const m = M('#d00000', {roughness:0.4}); return grp(mesh(new THREE.ConeGeometry(0.06, 0.2, 10), m, [-0.14, R + 0.02, 0.04], [0.2, 0, 0.4]), mesh(new THREE.ConeGeometry(0.06, 0.2, 10), m, [0.14, R + 0.02, 0.04], [0.2, 0, -0.4])); }
    case 'hat_pirate': return grp(mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.18, 3), M('#222'), [0, R + 0.06, 0], [0, Math.PI/2 + Math.PI, 0]), mesh(new THREE.SphereGeometry(0.04, 8, 6), M('#fff'), [0, R + 0.08, 0.2]));
    case 'hat_top': return grp(mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.36, 18), M('#222'), [0, R + 0.16, 0]), mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 20), M('#222'), [0, R - 0.02, 0]), mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.06, 18), M('#e63946'), [0, R + 0.03, 0]));
    case 'hat_wizard': return grp(mesh(new THREE.ConeGeometry(0.26, 0.7, 16), M('#3a0ca3'), [0, R + 0.3, -0.03], [-0.15, 0, 0]), mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.03, 20), M('#3a0ca3'), [0, R - 0.03, 0]), mesh(new THREE.OctahedronGeometry(0.06), M('#ffd23f', {emissive:'#ffd23f', emissiveIntensity:0.6}), [0, R + 0.3, 0.13]));
    case 'hat_crown': case 'hat_gold': { const gold = M(id === 'hat_gold' ? '#ffd23f' : '#f4c542', {metalness:0.9, roughness:0.25, emissive:id === 'hat_gold' ? '#7a5a00' : '#000', emissiveIntensity:0.4});
      const g = grp(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 16, 1, true), gold, [0, R + 0.04, 0])); for (let i=0;i<6;i++){ const a = i/6*Math.PI*2; g.add(mesh(new THREE.ConeGeometry(0.05, 0.12, 6), gold, [Math.cos(a)*0.19, R + 0.15, Math.sin(a)*0.19])); }
      g.add(mesh(new THREE.OctahedronGeometry(0.045), M('#e63946', {metalness:0.3, roughness:0.2}), [0, R + 0.05, 0.2])); return g; }
    case 'hat_sprout': return grp(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 5), M('#2d6a4f'), [0, R + 0.08, 0]), mesh(new THREE.SphereGeometry(0.08, 8, 6), M('#80ed99'), [-0.06, R + 0.17, 0], null, [1, 0.35, 0.6]), mesh(new THREE.SphereGeometry(0.08, 8, 6), M('#80ed99'), [0.06, R + 0.17, 0], null, [1, 0.35, 0.6]));
    case 'hat_phones': { const m = M('#222'); return grp(mesh(new THREE.TorusGeometry(0.29, 0.03, 6, 24, Math.PI), m, [0, 0.02, 0]), mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 14), M('#ef476f'), [-0.29, 0, 0], [0, 0, Math.PI/2]), mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 14), M('#ef476f'), [0.29, 0, 0], [0, 0, Math.PI/2])); }
    case 'hat_cowboy': { const m = M('#9c6644'); return grp(mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.2, 14), m, [0, R + 0.07, 0]), mesh(new THREE.TorusGeometry(0.3, 0.06, 6, 24), m, [0, R - 0.02, 0], [Math.PI/2, 0, 0], [1, 1, 0.5]), mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 20), m, [0, R - 0.02, 0])); }
    case 'hat_viking': { const g = grp(mesh(new THREE.SphereGeometry(0.29, 16, 8, 0, Math.PI*2, 0, Math.PI/2), M('#adb5bd', {metalness:0.7, roughness:0.35}), [0, 0.04, 0])); for (const sx of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.06, 0.3, 10), M('#fff8e7'), [sx*0.3, R + 0.02, 0], [0, 0, -sx*0.9])); return g; }
    case 'hat_unicorn': return grp(mesh(new THREE.ConeGeometry(0.06, 0.34, 12), M('#ffd6ff', {emissive:'#c77dff', emissiveIntensity:0.4}), [0, R + 0.1, 0.12], [0.5, 0, 0]));
    case 'face_patch': return grp(mesh(new THREE.CircleGeometry(0.06, 12), M('#111'), [0.09, 0.03, R + 0.005]), mesh(new THREE.TorusGeometry(0.275, 0.008, 4, 30), M('#111'), [0, 0.06, 0], [0, 0, 0.25]));
    case 'face_beard': return grp(mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI*2, Math.PI/2, Math.PI/2), M('#ffffff'), [0, -0.05, 0.08], null, [1.1, 1.3, 1]));
    case 'face_star': { const sh = new THREE.Shape(); for (let i=0;i<10;i++){ const a = i/10*Math.PI*2, rr = i % 2 ? 0.035 : 0.08; i ? sh.lineTo(Math.sin(a)*rr, Math.cos(a)*rr) : sh.moveTo(0, rr); } const geo = new THREE.ShapeGeometry(sh), m = M('#ffd23f', {emissive:'#ffb703', emissiveIntensity:0.5, side:THREE.DoubleSide}); return grp(mesh(geo, m, [-0.09, 0.03, R + 0.01]), mesh(geo, m, [0.09, 0.03, R + 0.01])); }
    case 'hat_frog': { const g = mesh(new THREE.SphereGeometry(0.3, 16, 10, 0, Math.PI*2, 0, Math.PI/2), M('#80b918'), [0, 0.03, 0]); const e = (x) => grp(mesh(new THREE.SphereGeometry(0.08, 10, 8), M('#fff'), [x, R + 0.08, 0.12]), mesh(new THREE.SphereGeometry(0.04, 8, 6), M('#111'), [x, R + 0.09, 0.19])); return grp(g, e(-0.12), e(0.12)); }
    case 'hat_halo': { const h = mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 28), M('#fff3b0', {emissive:'#ffd23f', emissiveIntensity:1.2}), [0, R + 0.25, 0], [Math.PI/2, 0, 0]); h.userData.bob = 1; return grp(h); }
    case 'face_blush': { const m = M('#ff8fab', {transparent:true, opacity:0.8}); return grp(mesh(new THREE.CircleGeometry(0.05, 12), m, [-0.15, -0.04, R - 0.04], [0, -0.5, 0]), mesh(new THREE.CircleGeometry(0.05, 12), m, [0.15, -0.04, R - 0.04], [0, 0.5, 0])); }
    case 'face_stache': { const m = M('#3d2c1e'); return grp(mesh(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), m, [-0.06, -0.08, R - 0.01], [0, 0, 1.2]), mesh(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), m, [0.06, -0.08, R - 0.01], [0, 0, -1.2])); }
    case 'face_glasses': case 'face_mono': { const m = M(id === 'face_mono' ? '#d4a017' : '#222', {metalness:0.6, roughness:0.3}); const g = grp(mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 18), m, [0.09, 0.02, R]));
      if (id === 'face_glasses'){ g.add(mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 18), m, [-0.09, 0.02, R])); g.add(mesh(new THREE.BoxGeometry(0.05, 0.015, 0.015), m, [0, 0.03, R])); } else g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.25, 4), m, [0.15, -0.1, R - 0.02])); return g; }
    case 'face_clown': return grp(mesh(new THREE.SphereGeometry(0.06, 12, 8), M('#e5383b', {roughness:0.3}), [0, -0.03, R + 0.02]));
    case 'face_sun': { const m = M('#111', {metalness:0.5, roughness:0.15}); return grp(mesh(new THREE.BoxGeometry(0.15, 0.08, 0.02), m, [-0.085, 0.02, R - 0.01]), mesh(new THREE.BoxGeometry(0.15, 0.08, 0.02), m, [0.085, 0.02, R - 0.01]), mesh(new THREE.BoxGeometry(0.34, 0.02, 0.02), m, [0, 0.05, R - 0.01])); }
    case 'face_googly': { const e = x => grp(mesh(new THREE.SphereGeometry(0.075, 12, 8), M('#fff'), [x, 0.03, R - 0.02]), mesh(new THREE.SphereGeometry(0.035, 8, 6), M('#111'), [x + 0.01, 0.02, R + 0.04])); return grp(e(-0.085), e(0.085)); }
    case 'face_ninja': return grp(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 20, 1, true), M('#1d3557', {side:THREE.DoubleSide}), [0, -0.1, 0]), mesh(new THREE.BoxGeometry(0.06, 0.2, 0.02), M('#1d3557'), [0.05, -0.12, -0.28], [0, 0, 0.3]));
  }
  return null;
}
// back items: origin = middle of upper back, -z = behind the character
export function buildBack(id){
  switch (id){
    case 'back_leg': return grp(mesh(new THREE.SphereGeometry(0.17, 12, 10), M('#c97c3a', {roughness:0.5}), [0, 0.05, -0.18], null, [1, 1.3, 0.9]), mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.25, 6), M('#fff'), [0, 0.32, -0.2]), mesh(new THREE.SphereGeometry(0.05, 8, 6), M('#fff'), [0, 0.45, -0.2]));
    case 'back_balloon': { const s = mesh(new THREE.CylinderGeometry(0.005, 0.005, 1.1, 4), M('#ddd'), [0, 0.55, -0.2]); const b = mesh(new THREE.SphereGeometry(0.22, 14, 12), M('#ff006e', {roughness:0.25}), [0, 1.2, -0.2], null, [1, 1.2, 1]); b.userData.bob = 1; return grp(s, b); }
    case 'back_shell': { const g = mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI*2, 0, Math.PI/2), M('#6a994e', {flatShading:true}), [0, 0, -0.12], [-Math.PI/2, 0, 0], [1, 0.55, 1.1]); return grp(g); }
    case 'back_cape': { const c = mesh(new THREE.PlaneGeometry(0.62, 0.95, 1, 4), M('#d00000', {side:THREE.DoubleSide}), [0, -0.3, -0.3], [0.15, 0, 0]); c.userData.cape = 1; return grp(c); }
    case 'back_guitar': return grp(mesh(new THREE.SphereGeometry(0.2, 14, 10), M('#bc6c25'), [0.05, -0.2, -0.24], null, [1, 1.2, 0.4]), mesh(new THREE.BoxGeometry(0.07, 0.6, 0.04), M('#6b4a2b'), [0.05, 0.25, -0.24], [0, 0, -0.1]), mesh(new THREE.CircleGeometry(0.06, 12), M('#222'), [0.05, -0.15, -0.33], [0, Math.PI, 0]));
    case 'back_sword': return grp(mesh(new THREE.BoxGeometry(0.08, 0.85, 0.03), M('#dee2e6', {metalness:0.8, roughness:0.25}), [0, 0.15, -0.3], [0, 0, 0.5]), mesh(new THREE.BoxGeometry(0.3, 0.05, 0.06), M('#ffd166', {metalness:0.6}), [-0.19, -0.2, -0.3], [0, 0, 0.5]), mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), M('#6b4226'), [-0.26, -0.33, -0.3], [0, 0, 0.5]));
    case 'back_umbrella': { const can = mesh(new THREE.ConeGeometry(0.55, 0.3, 8, 1, true), M('#ff595e', {side:THREE.DoubleSide}), [0, 0.95, -0.25]); return grp(mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 5), M('#333'), [0, 0.35, -0.25]), can); }
    case 'back_bat': case 'back_wings': { const m = M(id === 'back_bat' ? '#3c096c' : '#ffffff', {side:THREE.DoubleSide, roughness:0.6, emissive:id === 'back_wings' ? '#fff3b0' : '#000', emissiveIntensity:0.25});
      const sh = new THREE.Shape(); if (id === 'back_bat'){ sh.moveTo(0, 0); sh.lineTo(0.6, 0.3); sh.lineTo(0.55, 0.05); sh.lineTo(0.42, 0.12); sh.lineTo(0.35, -0.08); sh.lineTo(0.22, 0.02); sh.lineTo(0, -0.15); } else { sh.moveTo(0, 0); sh.quadraticCurveTo(0.35, 0.55, 0.65, 0.35); sh.quadraticCurveTo(0.45, 0.1, 0.5, -0.05); sh.quadraticCurveTo(0.25, -0.05, 0, -0.18); }
      const geo = new THREE.ShapeGeometry(sh); const l = mesh(geo, m, [-0.08, 0.05, -0.28], [0, Math.PI + 0.3, 0]), r = mesh(geo, m, [0.08, 0.05, -0.28], [0, -0.3, 0]); l.userData.flap = -1; r.userData.flap = 1; return grp(l, r); }
    case 'back_jet': { const m = M('#adb5bd', {metalness:0.7, roughness:0.3}); const g = grp(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 12), m, [-0.12, 0, -0.3]), mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 12), m, [0.12, 0, -0.3]), mesh(new THREE.BoxGeometry(0.3, 0.3, 0.06), M('#e63946'), [0, 0.02, -0.22]));
      for (const x of [-0.12, 0.12]){ const f = mesh(new THREE.ConeGeometry(0.08, 0.25, 10), new THREE.MeshBasicMaterial({color:'#ff9f1c', transparent:true, opacity:0.85}), [x, -0.35, -0.3], [Math.PI, 0, 0]); f.userData.flame = 1; g.add(f); } return g; }
  }
  return null;
}
export function paintOf(eq, teamColor){ const it = BYID[eq && eq.paint] || BYID.paint_team; return {color:it.col || teamColor, metal:it.metal || 0, glow:it.glow}; }
export function hammerOf(eq){ const it = BYID[eq && eq.ham] || BYID.ham_none; return it; }
export function buildHammer(id){
  const it = BYID[id] || BYID.ham_none, g = new THREE.Group();
  if (id === 'ham_leek'){ g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), M('#f8f9fa'), [0, -0.55, 0])); for (let i=0;i<3;i++) g.add(mesh(new THREE.ConeGeometry(0.06, 0.45, 6), M('#55a630'), [(i-1)*0.05, -1.05, 0], [Math.PI, 0, (i-1)*0.3])); return g; }
  if (id === 'ham_lolly'){ g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), M('#fff'), [0, -0.5, 0])); g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 20), M('#ff70a6'), [0, -0.95, 0], [Math.PI/2, 0, 0])); g.add(mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 20), M('#fff'), [0, -0.95, 0.045])); return g; }
  if (id === 'ham_bat'){ g.add(mesh(new THREE.CylinderGeometry(0.11, 0.04, 1.0, 10), M('#d4a373'), [0, -0.7, 0])); return g; }
  if (id === 'ham_fish'){ g.add(mesh(new THREE.SphereGeometry(0.17, 12, 8), M('#8ecae6', {metalness:0.4, roughness:0.3}), [0, -0.8, 0], null, [0.6, 1.8, 0.4])); g.add(mesh(new THREE.ConeGeometry(0.12, 0.18, 4), M('#219ebc'), [0, -0.45, 0])); return g; }
  const hd = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 10), M(it.col || '#ff3d7f', it.id === 'ham_gold' ? {metalness:0.9, roughness:0.25} : {}), [0, -0.82, 0], [0, 0, Math.PI/2]);
  const hh = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), M('#ffd23f'), [0, -0.55, 0]); g.add(hd, hh); return g;
}
// animate dynamic bits (propeller, flames, wings, cape, halo)
export function animCos(root, t, speed=0){
  root.traverse(o => { const u = o.userData; if (!u) return;
    if (u.spin) o.rotation.y = t*u.spin;
    if (u.flame) o.scale.set(1, 0.8 + Math.sin(t*40)*0.25 + speed*0.08, 1);
    if (u.flap) o.rotation.z = u.flap*(Math.sin(t*6)*0.25);
    if (u.cape) o.rotation.x = 0.15 + Math.min(1.1, speed*0.18) + Math.sin(t*5)*0.05;
    if (u.bob) o.position.y += Math.sin(t*3)*0.0015; });
}
