/* SRJ 3D — realistik kartrij, ikki komponentli kartrij va chelak modellari.
   Etiketkalar — mijozning haqiqiy dizayn fayllari (labels/*.jpg). */
import { THREE, MAT, Product, buildLatheProduct, sstep, ease, lerp } from './shared/vazira3d.js';

const TL = new THREE.TextureLoader();
const here = (p) => new URL(p, import.meta.url).href;

function labelMat(name, frontU, o = {}) {
  const t = TL.load(here(`./labels/${name}.jpg`));
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8; t.offset.x = frontU;
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: o.rough ?? 0.28, clearcoat: 0.9, clearcoatRoughness: 0.1, sheen: 0.15 });
}

export const M = {
  hdpe: (c = 0xf0f0ed) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.4, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }),
  black: () => new THREE.MeshPhysicalMaterial({ color: 0x1d1e22, roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
  grey: () => new THREE.MeshPhysicalMaterial({ color: 0x8f949c, roughness: 0.5, clearcoat: 0.2 }),
  clearGel: () => new THREE.MeshPhysicalMaterial({
    color: 0xe9eef0, roughness: 0.16, transmission: 0.7, thickness: 0.6, ior: 1.41,
    attenuationColor: new THREE.Color(0xb9cdd6), attenuationDistance: 0.5, clearcoat: 1, clearcoatRoughness: 0.08,
    sheen: 0.4, sheenColor: new THREE.Color(0xffffff),
  }),
  whitePaste: () => MAT.plombir({ color: 0xf6f6f3, glow: 0x0e0e0e, roughness: 0.4, sheen: 0xffffff }),
  greyPaste: () => MAT.plombir({ color: 0xd7d8d4, glow: 0x0a0a0a, roughness: 0.38, sheen: 0xffffff }),
  amber: () => new THREE.MeshPhysicalMaterial({
    color: 0xe0a24a, roughness: 0.08, transmission: 0.55, thickness: 0.5, ior: 1.5,
    attenuationColor: new THREE.Color(0xb8650f), attenuationDistance: 0.5, clearcoat: 1,
  }),
  blueMastic: () => MAT.plombir({ color: 0x2f76d8, glow: 0x020814, roughness: 0.3, sheen: 0x9cc8ff, bump: 1.6, rep: 4 }),
  nozzle: () => new THREE.MeshPhysicalMaterial({ color: 0xe9e9e4, roughness: 0.38, transmission: 0.12, thickness: 0.06, ior: 1.46, clearcoat: 0.4 }),
  gelFace: () => new THREE.MeshPhysicalMaterial({ color: 0xc9dbe2, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.5, sheenColor: new THREE.Color(0xffffff), bumpMap: MAT.plombir().bumpMap, bumpScale: 0.6 }),
  metal: () => new THREE.MeshPhysicalMaterial({ color: 0xd3d6db, metalness: 1, roughness: 0.22 }),
};

/* ---------- helpers ---------- */
function ringLathe(outer, inner, mat, segs = 72) {
  const pts = [...outer, ...inner.slice().reverse(), outer[0]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, segs); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function nozzleMesh(len = 1.05) {
  const outer = [[0.105, 0], [0.105, 0.16], [0.09, 0.2], [0.03, len], [0.018, len + 0.05]];
  const inner = [[0.093, 0], [0.093, 0.16], [0.078, 0.2], [0.018, len], [0.007, len + 0.05]];
  return ringLathe(outer, inner, M.nozzle(), 48);
}
function threadedNeck(y0, n = 6) {
  const p = [[0, y0 - 0.02], [0.078, y0 - 0.02]];
  for (let i = 0; i < n; i++) { const y = y0 + 0.03 + i * 0.035; p.push([0.086, y], [0.076, y + 0.017]); }
  p.push([0.07, y0 + 0.27], [0, y0 + 0.27]);
  return p;
}
const anchorOn = (obj, x, y, z) => { const a = new THREE.Object3D(); a.position.set(x, y, z); obj.add(a); return a; };

/* ---------- single cartridge (S94, Ultra Fix, S777) ---------- */
function cartridgeLayers({ R = 0.26, label, frontU, fill, fillCap, fillTitle, fillText, neck = true, tubeTitle = true, pistonTitle = true }) {
  const yb = -1.12, yt = 1.0;
  const layers = [
    { key: 'label', profile: [[0, -1.04], [R + 0.006, -1.04], [R + 0.006, 0.98], [0, 0.98]], mat: labelMat(label, frontU), uvFn: (x, y, z, u) => [u, (y + 1.04) / 2.02], noCap: true, N: 24 },
    { key: 'tube', title: tubeTitle ? 'Plastik kartrij' : '', text: 'Zich, mustahkam plastik korpus.', mat: M.hdpe(), anchor: [R - 0.005, -0.5], side: -1,
      profile: neck ? [[0, yb], [R, yb], [R, yt], [R - 0.02, yt + 0.06], [0.1, 1.15], [0.085, 1.19], [0, 1.19]] : [[0, yb], [R, yb], [R, yt], [R - 0.03, yt + 0.04], [0, yt + 0.04]] },
    { key: 'fill', title: fillTitle, text: fillText, mat: fill, capMat: fillCap, anchor: [R * 0.5, 0.35], side: 1,
      profile: neck ? [[0, -0.86], [R - 0.017, -0.86], [R - 0.017, yt - 0.01], [R - 0.035, yt + 0.045], [0.085, 1.13], [0.065, 1.19], [0, 1.19]] : [[0, -0.86], [R - 0.017, -0.86], [R - 0.017, yt - 0.005], [0, yt - 0.005]] },
    { key: 'piston', title: pistonTitle ? 'Porshen' : '', text: 'Pistolet bosganda massani bir tekis chiqaradi.', mat: M.grey(), anchor: [R * 0.6, -0.96], side: 1,
      profile: [[0, -1.07], [R - 0.017, -1.07], [R - 0.017, -0.86], [0, -0.86]] },
  ];
  if (neck) layers.push({ key: 'neck', profile: threadedNeck(1.19), mat: M.black(), N: 110 });
  return layers;
}

function buildCartridge(def) {
  const P = buildLatheProduct({ name: def.name, layers: cartridgeLayers(def), unwrapDur: 2.0 });
  const nz = nozzleMesh(); const rest = new THREE.Vector3(-0.62, -1.12, 0.25);
  nz.position.copy(rest); P.root.add(nz); P.nozzle = nz;
  P.layers.push({ key: 'nozzle', title: 'Nasadka', text: 'Uchini qiya kesing — chok qalinligini o‘zingiz tanlaysiz.', anchor: anchorOn(nz, 0, 0.75, 0), side: -1 });
  P.applyUnwrap = (t) => {
    const e = ease.inOut(sstep(0, 1, t));
    nz.position.set(lerp(rest.x, 0, e), lerp(rest.y, 1.2, e) + Math.sin(e * Math.PI) * 1.1, lerp(rest.z, 0, e));
    nz.rotation.set(0, e * Math.PI * 4, 0);
  };
  P.stages = ['Yopiq', 'Nasadka o‘rnatildi', 'Ichki kesim'];
  P.apply();
  return P;
}

/* ---------- dual cartridge (epoxy grout A + B) ---------- */
function buildDual(def) {
  const R = 0.3;
  const A = buildLatheProduct({ name: 'A', layers: cartridgeLayers({ R, label: 'epoxy-a', frontU: 0.72, fill: M.greyPaste(), fillTitle: 'A komponent', fillText: 'Epoksid asos — rangli, quyuq pasta.', neck: false }) });
  const B = buildLatheProduct({ name: 'B', layers: cartridgeLayers({ R, label: 'epoxy-b', frontU: 0.3, fill: M.amber(), fillTitle: 'B komponent', fillText: 'Qotiruvchi — aralashganda massani qattiq qiladi.', neck: false, tubeTitle: false, pistonTitle: false }) });
  A.root.position.x = -0.305; B.root.position.x = 0.305;
  const P = new Product({ name: def.name, unwrapDur: 2.2 });
  P.body.add(A.root, B.root);
  // manifold plate + outlet + cap
  const shape = new THREE.Shape(); const w = 0.31, r = 0.3;
  shape.absarc(-w, 0, r, Math.PI / 2, Math.PI * 1.5, false); shape.absarc(w, 0, r, -Math.PI / 2, Math.PI / 2, false);
  const plateG = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 32 });
  plateG.rotateX(-Math.PI / 2);
  const plate = new THREE.Mesh(plateG, M.hdpe(0xf4f4f2)); plate.position.y = 1.04; plate.castShadow = true; plate.receiveShadow = true;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.2, 48), M.hdpe(0xf4f4f2)); collar.position.y = 1.22; collar.castShadow = true;
  const capG = new THREE.CylinderGeometry(0.3, 0.3, 0.3, 96, 1);
  const cp = capG.attributes.position; for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i), rr = Math.hypot(x, z); if (rr > 0.29) { const a = Math.atan2(z, x), k = 1 + 0.025 * (Math.cos(a * 48) > 0 ? 1 : 0); cp.setX(i, x * k); cp.setZ(i, z * k); } }
  capG.computeVertexNormals();
  const cap = new THREE.Mesh(capG, M.hdpe(0xf7f7f5)); cap.position.y = 1.42; cap.castShadow = true;
  P.body.add(plate, collar, cap);
  // static mixer nozzle
  const mixer = new THREE.Group();
  const tube = ringLathe([[0.075, 0], [0.075, 0.18], [0.055, 0.24], [0.05, 1.5], [0.02, 1.62]], [[0.063, 0], [0.063, 0.18], [0.045, 0.24], [0.04, 1.5], [0.01, 1.62]], M.nozzle(), 40);
  const helixPts = []; for (let i = 0; i <= 160; i++) { const t = i / 160; helixPts.push(new THREE.Vector3(Math.cos(t * 40) * 0.022, 0.26 + t * 1.2, Math.sin(t * 40) * 0.022)); }
  const helix = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 400, 0.011, 6), M.hdpe(0xffffff));
  mixer.add(tube, helix); const mRest = new THREE.Vector3(0.95, -1.12, 0.1); mixer.position.copy(mRest);
  P.root.add(mixer);
  P.layers = [...A.layers, ...B.layers, { key: 'mixer', title: 'Aralashtirgich nasadka', text: 'A va B ichkarida spiral bo‘ylab bir xil aralashadi.', anchor: anchorOn(mixer, 0, 1.0, 0), side: 1 }];
  P.applyUnwrap = (t) => {
    const lift = sstep(0, 0.45, t), m = ease.inOut(sstep(0.35, 1, t));
    cap.position.set(-lift * 0.9, 1.42 + lift * 0.9, lift * 0.3); cap.rotation.set(0, lift * Math.PI * 2, lift * 0.5);
    cap.visible = t < 0.98; cap.material.transparent = true; cap.material.opacity = 1 - sstep(0.4, 0.75, t);
    mixer.position.set(lerp(mRest.x, 0, m), lerp(mRest.y, 1.3, m) + Math.sin(m * Math.PI) * 1.2, lerp(mRest.z, 0, m));
    mixer.rotation.set(0, m * Math.PI * 3, 0);
  };
  P.applyCut = (t) => { A.applyCut(t); B.applyCut(t); };
  P.applyExplode = () => {};
  P.stages = ['Yopiq', 'Aralashtirgich o‘rnatildi', 'Ichki kesim'];
  P.apply();
  return P;
}

/* ---------- 10 kg bucket ---------- */
function buildBucket(def) {
  const rO = (y) => 0.686 + (0.759 - 0.686) * (y + 0.8) / 1.56;
  const rI = (y) => rO(y) - 0.026;
  const wall = [[0, -0.8], [0.655, -0.8], [0.684, -0.775], [rO(0.6), 0.6], [rO(0.6) + 0.022, 0.615], [rO(0.7) + 0.022, 0.7], [rO(0.72), 0.72],
    [rO(0.76), 0.76], [0.8, 0.775], [0.805, 0.81], [0.79, 0.84], [0.748, 0.84], [rI(0.8), 0.8], [rI(-0.76), -0.76], [0.63, -0.774], [0, -0.774]];
  const P = buildLatheProduct({
    name: def.name, unwrapDur: 2.0,
    layers: [
      { key: 'label', profile: [[0, -0.62], [rO(-0.62) + 0.005, -0.62], [rO(0.58) + 0.005, 0.58], [0, 0.58]], mat: labelMat('bucket', 0.5, { rough: 0.32 }), uvFn: (x, y, z, u) => [u, 0.006 + 0.988 * (y + 0.62) / 1.2], noCap: true, N: 24 },
      { key: 'bucket', title: 'Plastik chelak, 10 kg', text: 'Qalin devor, qopqog‘i zich yopiladi.', profile: wall, mat: M.hdpe(0xf3f3f1), anchor: [rO(-0.2) - 0.01, -0.2], side: -1, N: 160 },
      { key: 'mastic', title: 'Gidroizolyatsion massa', text: 'Suv o‘tkazmaydigan, namlikka chidamli qoplama.', profile: [[0, -0.774], [0.63, -0.774], [rI(0.44) - 0.002, 0.44], [0, 0.44]], mat: M.blueMastic(), anchor: [0.35, 0.05], side: 1, disp: { amp: 0.018, freq: 4 } },
    ],
  });
  // lid
  const lidP = [[0, 0.83], [0.808, 0.83], [0.818, 0.86], [0.812, 0.93], [0.78, 0.955], [0.74, 0.94], [0.72, 0.915], [0.5, 0.92], [0.48, 0.95], [0, 0.955]];
  const lidG = new THREE.LatheGeometry(lidP.map(([r, y]) => new THREE.Vector2(r, y)), 96); lidG.computeVertexNormals();
  const lid = new THREE.Mesh(lidG, M.hdpe(0xf6f6f4)); lid.castShadow = true; lid.receiveShadow = true;
  const lidG2 = new THREE.Group(); lidG2.add(lid); P.root.add(lidG2);
  // handle: metal wire lying down the back + plastic grip
  const pts = []; const tilt = 1.95;
  for (let i = 0; i <= 64; i++) { const th = (i / 64) * Math.PI; pts.push(new THREE.Vector3(-0.8 * Math.cos(th), 0.62 + 0.8 * Math.sin(th) * Math.cos(tilt), -0.84 * Math.sin(th) * Math.sin(tilt))); }
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.012, 10), M.metal()); wire.castShadow = true;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 24), M.black());
  grip.rotation.z = Math.PI / 2; grip.position.copy(pts[32]);
  const ears = [-1, 1].map((s) => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.12), M.hdpe(0xf0f0ee)); e.position.set(s * 0.775, 0.64, 0); e.castShadow = true; return e; });
  P.root.add(wire, grip, ...ears);
  P.layers.push({ key: 'gloves', title: 'Komplektda qo‘lqop', text: 'Ish qo‘lqoplari chelak bilan birga keladi.', anchor: anchorOn(lidG2, -0.3, 0.95, 0.2), side: -1 });
  P.applyUnwrap = (t) => {
    const e = ease.inOut(sstep(0, 1, t));
    lidG2.position.set(-e * 0.1, e * 0.75 + Math.sin(e * Math.PI) * 0.25, -e * 0.95);
    lidG2.rotation.set(-e * 1.15, 0, e * 0.1);
  };
  P.stages = ['Yopiq', 'Qopqoq ochildi', 'Ichki kesim'];
  P.apply();
  P.root.position.y = -0.32;
  return P;
}

/* ---------- catalogue (facts from SRJ packaging) ---------- */
export const SRJ = [
  { key: 's94', name: 'Silicon S94', ru: 'Универсальный и герметичный', kind: 'Silikon germetik', volume: '350 ml', color: 'Shaffof',
    desc: 'Universal silikon germetik: oyna, akvarium, santexnika va hammom choklari uchun.',
    uses: ['Rom va oyna', 'Sanuzel', 'Oshxona', 'Akvarium', 'Santexnika'],
    build: () => buildCartridge({ name: 'Silicon S94', label: 's94', frontU: 0.74, fill: M.clearGel(), fillCap: M.gelFace(), fillTitle: 'Silikon massa', fillText: 'Shaffof, elastik — qotgach ham egiluvchan.' }) },
  { key: 'ultrafix', name: 'Ultra Fix', ru: 'Монтажный клей', kind: 'Montaj kleyi', volume: '330 ml', color: 'Shaffof',
    desc: 'Kauchukli montaj kleyi: plastik, g‘isht, shisha, beton va gipsni mahkam yopishtiradi.',
    uses: ['Plastik', 'G‘isht', 'Shisha', 'Beton', 'Gips'],
    build: () => buildCartridge({ name: 'Ultra Fix', label: 'ultrafix', frontU: 0.73, fill: M.clearGel(), fillCap: M.gelFace(), fillTitle: 'Kauchukli klej', fillText: 'Shaffof massa — yuqori adgeziya.' }) },
  { key: 's777', name: 'Жидкий гвоздь S777', ru: 'Акриловый монтажный клей', kind: 'Suyuq mix', volume: '300 ml', color: 'Oq',
    desc: 'Akrilli montaj kleyi ichki ishlar uchun. Yuzasi 15 daqiqada quriydi.',
    uses: ['Plintus', 'Yoriqlarni yopish', 'Shift karnizi', 'Eshik ramkasi'],
    build: () => buildCartridge({ name: 'S777', label: 's777', frontU: 0.72, fill: M.whitePaste(), fillTitle: 'Akril pasta', fillText: 'Oq, bo‘yasa bo‘ladigan massa.' }) },
  { key: 'epoxy', name: 'Эпоксидная затирка', ru: 'Глянцевая, двухкомпонентная', kind: 'Epoksid zatirka', volume: '450 ml', color: 'A + B',
    desc: 'Ikki komponentli epoksid zatirka: plitka choklari uchun, hidsiz, A+ emissiya sinfi.',
    uses: ['Plitka choklari', 'Hammom', 'Devor va issiq pol', 'Oshxona fartugi'],
    build: () => buildDual({ name: 'Эпоксидная затирка' }) },
  { key: 'gidro', name: 'Гидроизоляция', ru: 'Водонепроницаемый и влагостойкий', kind: 'Gidroizolyatsiya', volume: '10 kg', color: 'Ko‘k',
    desc: 'Suv o‘tkazmaydigan qoplama: tom, basseyn, hammom va yerto‘la uchun. Yaroqlilik muddati 24 oy.',
    uses: ['Tom', 'Basseyn', 'Hammom', 'Yerto‘la', 'Balkon'],
    build: () => buildBucket({ name: 'Гидроизоляция' }) },
];
