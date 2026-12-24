/* D&D Map Builder - figures, part 6: lights and camera for looking at one figure. */
'use strict';
(function (root) {
  const F = root.Figures;
  F.Stage = class {
    constructor(canvas) {
      const T = F.THREE; // a richer, painterly version of three.js's film look
      if (!/figPunch/.test(T.ShaderChunk.tonemapping_pars_fragment)) T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('color = AgXOutsetMatrix * color;', '/* figPunch */ color = pow( max( color, vec3( 0.0 ) ), vec3( 1.28 ) ); color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.28 );\n\tcolor = AgXOutsetMatrix * color;');
      this.canvas = canvas; const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.AgXToneMapping; r.toneMappingExposure = 1.42; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
      this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(24, 1, 0.05, 60);
      // a painted room for reflections: warm window on one side, cool sky on the other
      const env = new T.Scene(); const box = (c, i, p, s) => { const m = new T.Mesh(new T.BoxGeometry(...s), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(...p); env.add(m); }; env.add(new T.Mesh(new T.SphereGeometry(20, 16, 12), new T.MeshBasicMaterial({ color: '#3a3430', side: T.BackSide }))); box('#ffd9a0', 9, [-7, 5, 6], [4, 5, 1]); box('#9cc0ff', 5, [9, 4, -3], [1, 6, 6]); box('#fff0dc', 3, [0, 10, 2], [8, 1, 6]); box('#5a4028', 0.8, [0, -8, 0], [20, 1, 20]);
      const pm = new T.PMREMGenerator(r); this.scene.environment = pm.fromScene(env, 0.03).texture; this.scene.environmentIntensity = 0.55;
      const key = this.key = new T.DirectionalLight('#ffeedd', 2.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 4; this.scene.add(key, key.target);
      const rim = this.rim = new T.DirectionalLight('#b9d0f0', 1.7); this.scene.add(rim, rim.target); const fill = this.fill = new T.DirectionalLight('#e8d8ff', 0.5); this.scene.add(fill, fill.target); this.scene.add(new T.HemisphereLight('#cfe0ff', '#6a4a30', 0.35));
    }
    size(w, h, pr = 1) { this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    look(y, span, yaw = 0, pitch = 0, x = 0) { // span: metres from top to bottom of the picture at the figure
      const T = F.THREE; const d = span / 2 / Math.tan(this.cam.fov * Math.PI / 360); this.cam.position.set(x + Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); this.cam.lookAt(x, y, 0);
      const r = Math.max(0.35, span * 0.75); const put = (l, a, e) => { l.position.set(x + Math.sin(yaw * 0.5 + a) * Math.cos(e) * 6, y + Math.sin(e) * 6, Math.cos(yaw * 0.5 + a) * Math.cos(e) * 6); l.target.position.set(x, y, 0); }; put(this.key, -0.75, 0.62); put(this.rim, 2.5, 0.5); put(this.fill, 1.0, 0.1); const c = this.key.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 14; c.updateProjectionMatrix();
    }
    draw() { this.r.render(this.scene, this.cam); }
  };
})(typeof window !== 'undefined' ? (window.MA = window.MA || {}) : globalThis);
/* a head-and-shoulders view that suits every people: small folk closer, horns and tall hair still in the picture */
(function (root) { const F = root.Figures; F.frame = (st, fig, yaw) => { const m = fig.marks, k = fig.k, lo = fig.lo, H = m.top - m.chin[1]; let tall = 0; fig.group.traverse((o) => { if (/^(ear-back|crest|tufts|hat|plume|horn\d)$/.test(o.name)) { const A = o.geometry.attributes.position; for (let i = 0; i < A.count; i += 3) tall = Math.max(tall, A.getY(i)); } }); const top = Math.max(m.top + (fig.spec.horns ? 0.55 : 0.1), Math.min(tall, m.top + 1.15)); const y0 = m.chin[1] - H * 0.52, y1 = top + H * 0.13; st.look(((y0 + y1) / 2 - lo) * k, (y1 - y0) * k, yaw === undefined ? (fig.spec.seed % 2 ? 0.3 : -0.3) : yaw, 0, 0); }; })(typeof window !== 'undefined' ? (window.MA = window.MA || {}) : globalThis);
