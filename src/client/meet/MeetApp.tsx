// /meet: the leaders of the office, one at a time, each standing on a floating piece of their floor in a
// world of their own colour. A lobby where they all stand in a row; click one to step into their world, then
// scroll: who they are, what their desk makes, the team, tasks to try, a big statement, the line-up, questions, the door.
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { TEAM_BY_ID } from "../../shared/team";
import { portrait } from "../chatapp/portrait";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildToy, type Toy } from "./toy3d";
import { PERSONAS } from "../office/personas";
import { LEADERS, teamOf } from "./leaders";
import { hit } from "../hits";
import { ShareCard } from "./ShareCard";
import { StagePanel } from "./StagePanel";
import { ResultShare } from "./ResultShare";
import { loadToday, TodayCard, TodayModal, useDraft, useToday } from "./Today";
import { useStage } from "./stageTask";
import "./meet.css";

const LOGO = `<svg viewBox="0 0 100 100" width="34" height="34" aria-hidden="true"><polygon points="6,50 50,72 50,88 6,66" fill="#1E3FAE"/><polygon points="50,72 94,50 94,66 50,88" fill="#2549C8"/><polygon points="50,28 94,50 50,72 6,50" fill="#6f92ff"/><circle cx="50" cy="48" r="12" fill="#FFB020"/></svg>`;

/** A floor tile like the office's: light wood planks with a thin grid. */
function floorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#E8DBC4";
  g.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 8; r++)
    for (let k = 0; k < 4; k++) {
      const off = r % 2 ? 64 : 0;
      g.fillStyle = ["#E9DCC6", "#E2D3B8", "#EDE2CF", "#DFCFB3"][(r + k) % 4];
      g.fillRect(k * 128 + off - 128, r * 64, 126, 62);
      g.fillRect(k * 128 + off + 384, r * 64, 126, 62);
    }
  g.strokeStyle = "rgba(120,90,50,.18)";
  g.lineWidth = 3;
  g.strokeRect(2, 2, 508, 508);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A soft round shadow (or glow) as a texture. */
function blobTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/** The light from above: a cone that fades towards the bottom. */
function beamMaterial(color: string) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 0.32 } },
    vertexShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform vec3 color; uniform float strength; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(1.0 - abs(dot(vN, vV)), 1.6); float fall = smoothstep(0.0, 0.95, vUv.y); gl_FragColor = vec4(color, (1.0 - edge) * fall * strength); }",
  });
}

/** A floating piece of the office floor, with a ring of light round its edge. */
function podium(glow: string, small = false, plant = true): THREE.Group {
  const g = new THREE.Group();
  const s = small ? 0.72 : 1;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.64 * s, 0.56 * s, 0.2 * s, 72), new THREE.MeshStandardMaterial({ color: "#151C34", metalness: 0.55, roughness: 0.32 }));
  base.position.y = -0.1 * s;
  base.castShadow = base.receiveShadow = true;
  g.add(base);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.66 * s, 0.66 * s, 0.025 * s, 72), new THREE.MeshStandardMaterial({ color: "#E7ECF7", metalness: 0.2, roughness: 0.4 }));
  lip.position.y = 0.0;
  lip.receiveShadow = true;
  g.add(lip);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6 * s, 0.009 * s, 8, 120), new THREE.MeshBasicMaterial({ color: glow }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.2 * s;
  g.add(ring);
  // the office floor on top, turned like the 2D view
  const tile = new THREE.Mesh(new THREE.BoxGeometry(0.74 * s, 0.035 * s, 0.74 * s), [
    new THREE.MeshStandardMaterial({ color: "#CDBA98" }),
    new THREE.MeshStandardMaterial({ color: "#CDBA98" }),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: "#CDBA98" }),
    new THREE.MeshStandardMaterial({ color: "#BFA983" }),
    new THREE.MeshStandardMaterial({ color: "#BFA983" }),
  ]);
  tile.position.y = 0.03 * s;
  tile.rotation.y = Math.PI / 4;
  tile.receiveShadow = true;
  g.add(tile);
  // a plant in the back corner, like the office's (not behind someone standing on it)
  if (!plant) return g;
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.04 * s, 0.08 * s, 16), new THREE.MeshToonMaterial({ color: "#E8E1D5" }));
  pot.position.set(0, 0.09 * s, -0.42 * s);
  pot.castShadow = true;
  g.add(pot);
  const leaf = new THREE.MeshToonMaterial({ color: "#3FA35B" });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 12, 10), leaf);
    l.position.set(Math.cos(a) * 0.035 * s, 0.17 * s + (i % 2) * 0.02 * s, -0.42 * s + Math.sin(a) * 0.035 * s);
    l.castShadow = true;
    g.add(l);
  }
  return g;
}

/** Leaders with a generated, rigged model (the rest are built in code). */
const GENERATED: Partial<Record<string, string>> = { jason: "/meet/jason.glb" };

/** A generated figure: its own idle, a wave when asked, the head turning to the pointer. Same shape as a Toy. */
function generatedFigure(url: string): Toy {
  const root = new THREE.Group();
  let mixer: THREE.AnimationMixer | null = null;
  let head: THREE.Object3D | null = null;
  let idle: THREE.AnimationAction | null = null;
  let wave: THREE.AnimationAction | null = null;
  let lastT = -1;
  let waving = false;
  new GLTFLoader().load(url, (g) => {
    const model = g.scene;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
      }
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const k = 1.42 / (box.max.y - box.min.y);
    model.scale.setScalar(k);
    model.position.y = -box.min.y * k;
    root.add(model);
    head = model.getObjectByName("mixamorigHead") ?? null;
    mixer = new THREE.AnimationMixer(model);
    const clip = (word: string) => g.animations.find((a) => a.name.toLowerCase().includes(word));
    const ic = clip("idle"), wc = clip("wave");
    if (ic) (idle = mixer.clipAction(ic)).play();
    if (wc) {
      wave = mixer.clipAction(wc);
      wave.setLoop(THREE.LoopOnce, 1);
      wave.clampWhenFinished = true;
      mixer.addEventListener("finished", (ev) => {
        if (ev.action !== wave || !idle) return;
        idle.reset().play();
        wave.crossFadeTo(idle, 0.6, false);
      });
    }
  });
  return {
    root,
    update(t, o) {
      const dt = lastT < 0 ? 0 : Math.max(0, Math.min(0.05, t - lastT));
      lastT = t;
      if (o.wave > 0 && !waving && wave) {
        waving = true;
        wave.reset().play();
        if (idle) idle.crossFadeTo(wave, 0.35, false);
      }
      if (o.wave === 0) waving = false;
      mixer?.update(dt);
      if (head) {
        head.rotation.y += o.lookX * 0.4;
        head.rotation.x += o.lookY * 0.12;
      }
    },
  };
}

const N = LEADERS.length;
/** the stops in a leader's world, after the lobby */
const STEPS = ["who", "makes", "team", "try", "statement", "lineup", "faq", "join"] as const;
const LAST = STEPS.length - 1;
const NAV = [
  { k: 0, label: "Who", icon: "👋" },
  { k: 1, label: "What they make", icon: "✦" },
  { k: 2, label: "The team", icon: "◉" },
  { k: 3, label: "Try it", icon: "↗" },
] as const;
// the lobby: AgentFloor's own deep night blue, with a warm spotlight like the dot in the logo
const LOBBY_WORLD = { top: "#070C24", bottom: "#13246B", glow: "#FFE2B8", accent: "#FFC864" };
const FAQ = [
  ["Is it free?", "Yes. Everyone gets a daily allowance of tasks, chats, pictures and builds, with no sign-up. Verified $AGFL holders get more."],
  ["What can the team make?", "Plans, research, documents, websites, apps, games, videos, shop and launch kits, finance and legal paperwork, and more. Each desk has its own tools."],
  ["Do I need an account?", "No. Open the office and give a task. An account is only there if you want your work on more than one device."],
  ["Where does my work go?", "It's kept in your browser, in My work and Files. Your task is sent to the AI models that do the work, and nothing else is shared."],
  ["Can I talk to them?", "Yes. Chat with anyone, call the office out loud, or give Jason one task and watch the whole office work on it."],
] as const;

/** a camera position and where it looks, for each stop (x, y, z, look x, look y, look z) */
const CAM: Record<string, number[]> = {
  lobby: [0, 1.75, 7.6, 0, 0.42, 0],
  who: [0, 1.3, 6.1, 0, 0.72, 0],
  makes: [1.75, 1.35, 4.5, 0.2, 0.82, 0],
  team: [0.25, 1.3, 2.7, 0, 1.08, 0],
  try: [-1.75, 1.35, 4.5, -0.2, 0.82, 0],
  statement: [0, 1.05, 6.9, 0, 0.85, 0],
  lineup: [0, 1.5, 8.6, 0, 1.05, -1],
  faq: [-1.9, 1.35, 6.6, -1.55, 0.78, 0],
  join: [0, 1.6, 7.4, 0, 0.42, 0],
};
const ss = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (d: number) => {
  while (d > N / 2) d -= N;
  while (d < -N / 2) d += N;
  return d;
};

export function MeetApp() {
  const host = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(() => {
    const k = LEADERS.findIndex((l) => l.id === new URLSearchParams(location.search).get("leader"));
    return k >= 0 ? k : 0;
  });
  const [inWorld, setInWorld] = useState(() => new URLSearchParams(location.search).has("leader"));
  const [stop, setStop] = useState(0);
  const [faqOpen, setFaqOpen] = useState(0);
  const [share, setShare] = useState(false);
  const [shareResult, setShareResult] = useState<string | null>(null);
  const [todayOpen, setTodayOpen] = useState(false);
  const stage = useStage();
  /** set to ask the figure in front for a wave (a task came back done) */
  const waveNow = useRef(false);
  const state = useRef({ i, inWorld, stop });
  state.current = { i, inWorld, stop };
  const L = LEADERS[i];
  const e = TEAM_BY_ID[L.id];
  const team = teamOf(L);

  const pick = (k: number) => setI(((k % N) + N) % N);
  const enter = () => {
    setInWorld(true);
    setStop(0);
    hit("leader", true);
  };
  /** to a leader's "try it" stop: where a task given on the stage is shown */
  const toTask = (id: string) => {
    const k = LEADERS.findIndex((l) => l.id === id);
    if (k < 0) return;
    setI(k);
    setInWorld(true);
    setStop(STEPS.indexOf("try"));
  };

  // private visitor counts: the front page opened, a shared card's link, a leader's world straight from a link
  useEffect(() => {
    hit("landing", true);
    const u = new URL(location.href);
    if (u.searchParams.get("via") === "card") {
      hit("card_open", true);
      u.searchParams.delete("via");
      history.replaceState(null, "", u.toString());
    }
    if (u.searchParams.get("via") === "result") {
      hit("result_open", true);
      u.searchParams.delete("via");
      history.replaceState(null, "", u.toString());
    }
    if (u.searchParams.has("leader")) hit("leader", true);
    loadToday();
  }, []);
  // the leader waves when the task given on their stage comes back done
  useEffect(() => {
    if (stage.status === "done" && stage.leader === L.id && inWorld) waveNow.current = true;
  }, [stage.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeShareResult = useCallback(() => setShareResult(null), []);
  const closeToday = useCallback(() => setTodayOpen(false), []);
  /** today's task, taken to its leader's stage with the task typed in */
  const tryToday = () => {
    const t = useToday.getState().today;
    if (!t) return;
    setTodayOpen(false);
    useDraft.setState({ leader: t.leader, text: t.task });
    hit("today_try", true);
    toTask(t.leader);
  };
  const leave = () => {
    setInWorld(false);
    setStop(0);
  };
  const go = (d: number) => setStop((s) => Math.max(0, Math.min(LAST, s + d)));

  useEffect(() => {
    document.title = inWorld ? `${e.name} · ${L.desk} · AgentFloor` : "Meet the leaders · AgentFloor";
    const u = new URL(location.href);
    if (inWorld) u.searchParams.set("leader", L.id);
    else u.searchParams.delete("leader");
    history.replaceState(null, "", u.toString());
  }, [i, inWorld]); // eslint-disable-line react-hooks/exhaustive-deps

  // the wheel, keys and swipes: across the lobby, or down through a leader's world
  useEffect(() => {
    let last = 0;
    const move = (d: number, axis: "x" | "y") => {
      const s = state.current;
      if (!s.inWorld) {
        pick(s.i + d);
        return;
      }
      if (axis === "y") go(d);
      else pick(s.i + d);
    };
    const inside = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable], .mt-scroll, .mt-modal");
    const onKey = (ev: KeyboardEvent) => {
      if (inside(ev.target)) return;
      const s = state.current;
      if (ev.key === "ArrowRight") move(1, "x");
      else if (ev.key === "ArrowLeft") move(-1, "x");
      else if (ev.key === "ArrowDown" || ev.key === " ") s.inWorld ? go(1) : enter();
      else if (ev.key === "ArrowUp") s.inWorld && (s.stop === 0 ? leave() : go(-1));
      else if (ev.key === "Enter" && !s.inWorld) enter();
      // Escape closes an open card first (it has its own handler); only with none open does it leave the world
      else if (ev.key === "Escape" && s.inWorld && !document.querySelector(".mt-modal")) leave();
      else return;
      ev.preventDefault();
    };
    const onWheel = (ev: WheelEvent) => {
      if (inside(ev.target)) return;
      const dx = ev.deltaX, dy = ev.deltaY;
      if (Math.abs(dx) + Math.abs(dy) < 14 || performance.now() - last < 750) return;
      last = performance.now();
      const s = state.current;
      if (!s.inWorld) move((Math.abs(dx) > Math.abs(dy) ? dx : dy) > 0 ? 1 : -1, "x");
      else if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, "x");
      else if (dy < 0 && s.stop === 0) leave();
      else go(dy > 0 ? 1 : -1);
    };
    let sx = 0, sy = 0, held = false;
    const onStart = (ev: TouchEvent) => {
      held = inside(ev.target);
      sx = ev.touches[0].clientX;
      sy = ev.touches[0].clientY;
    };
    const onEnd = (ev: TouchEvent) => {
      if (held) return;
      const dx = ev.changedTouches[0].clientX - sx, dy = ev.changedTouches[0].clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 50) return;
      const s = state.current;
      if (Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1, "x");
      else if (!s.inWorld) dy < 0 && enter();
      else if (dy > 0 && s.stop === 0) leave();
      else go(dy < 0 ? 1 : -1);
    };
    addEventListener("keydown", onKey);
    addEventListener("wheel", onWheel, { passive: true });
    addEventListener("touchstart", onStart, { passive: true });
    addEventListener("touchend", onEnd, { passive: true });
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("wheel", onWheel);
      removeEventListener("touchstart", onStart);
      removeEventListener("touchend", onEnd);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fogColor = new THREE.Color(LOBBY_WORLD.bottom);
    scene.fog = new THREE.Fog(fogColor, 8, 18);
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    scene.add(new THREE.HemisphereLight("#FFF6EC", "#26305C", 0.95));
    const key = new THREE.DirectionalLight("#FFF1DC", 1.75);
    key.position.set(1.6, 4.2, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 14;
    key.shadow.camera.left = key.shadow.camera.bottom = -2.2;
    key.shadow.camera.right = key.shadow.camera.top = 2.2;
    key.shadow.bias = -0.0004;
    key.shadow.radius = 4;
    scene.add(key);
    const rim = new THREE.DirectionalLight(LOBBY_WORLD.glow, 2.4);
    rim.position.set(-2.4, 2.2, -2.8);
    scene.add(rim);
    const back = new THREE.DirectionalLight("#FFFFFF", 2.4);
    back.position.set(1.2, 2.6, -3.2);
    scene.add(back);
    const fill = new THREE.PointLight(LOBBY_WORLD.accent, 0.9, 6, 2);
    fill.position.set(0.9, 0.6, 1.6);
    scene.add(fill);

    // the podium in the middle, the light above it, a shadow far below
    const pod = podium(LOBBY_WORLD.glow, false, false);
    scene.add(pod);
    const glowMats: THREE.MeshBasicMaterial[] = [];
    pod.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (m?.isMeshBasicMaterial) glowMats.push(m);
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: blobTexture("rgba(5,10,30,.55)", "rgba(5,10,30,0)"), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.62;
    scene.add(shadow);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: blobTexture("rgba(255,255,255,.42)", "rgba(255,255,255,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.position.set(0, 0.85, -0.9);
    scene.add(halo);
    const beamMat = beamMaterial(LOBBY_WORLD.glow);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.95, 3.2, 64, 1, true), beamMat);
    beam.position.y = 1.45;
    scene.add(beam);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.06, 48), new THREE.MeshStandardMaterial({ color: "#0E1530", metalness: 0.6, roughness: 0.3 }));
    lamp.position.y = 3.05;
    scene.add(lamp);
    const lampGlow = new THREE.Mesh(new THREE.CircleGeometry(0.19, 48), new THREE.MeshBasicMaterial({ color: "#FFFFFF" }));
    lampGlow.rotation.x = Math.PI / 2;
    lampGlow.position.y = 3.019;
    scene.add(lampGlow);

    // everyone: built as they're first needed
    const slots = LEADERS.map((_, k) => {
      const g = new THREE.Group();
      g.userData.slot = k;
      scene.add(g);
      return { g, k, toy: null as Toy | null, pos: new THREE.Vector3(0, 0, -3), scale: 0.6, rot: 0 };
    });
    const ensure = (k: number) => {
      const sl = slots[((k % N) + N) % N];
      if (!sl.toy) {
        const id = LEADERS[sl.k].id;
        const url = GENERATED[id];
        sl.toy = url ? generatedFigure(url) : buildToy(TEAM_BY_ID[id], { ...(PERSONAS[id]?.look ?? {}) });
        sl.toy.root.traverse((o) => (o.userData.slot = sl.k));
        sl.g.add(sl.toy.root);
      }
      return sl;
    };
    // the lobby shows the neighbours first; the rest arrive just after
    for (let o = -3; o <= 3; o++) ensure(state.current.i + o);
    const later = window.setTimeout(() => LEADERS.forEach((_, k) => ensure(k)), 900);

    // dust in the light
    const DN = 140;
    const pts = new Float32Array(DN * 3);
    for (let d = 0; d < DN; d++) {
      const r = Math.random() * 0.85, a = Math.random() * Math.PI * 2;
      pts[d * 3] = Math.cos(a) * r;
      pts[d * 3 + 1] = Math.random() * 2.8;
      pts[d * 3 + 2] = Math.sin(a) * r;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: "#FFFFFF", size: 0.012, transparent: true, opacity: 0.55, depthWrite: false })));

    // clicking someone in the lobby brings them forward; the one in front opens their world
    const ray = new THREE.Raycaster();
    const onClick = (ev: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(slots.map((s) => s.g), true)[0];
      if (!hit) return;
      let o: THREE.Object3D | null = hit.object;
      while (o && o.userData.slot === undefined) o = o.parent;
      if (!o) return;
      const k = o.userData.slot as number;
      const s = state.current;
      if (s.inWorld && s.stop === 5) {
        // in the line-up: open that leader's world
        setI(k);
        setStop(0);
      } else if (!s.inWorld) k === s.i ? enter() : setI(k);
      else if (k === s.i) waveAt = performance.now();
    };
    renderer.domElement.addEventListener("click", onClick);
    const onHover = (ev: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      renderer.domElement.style.cursor = ray.intersectObjects(slots.map((s) => s.g), true).length ? "pointer" : "default";
    };
    renderer.domElement.addEventListener("pointermove", onHover);

    const look = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (ev: PointerEvent) => {
      look.tx = (ev.clientX / window.innerWidth) * 2 - 1;
      look.ty = (ev.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove);

    let phone = false;
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      phone = w < 760;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = phone ? 36 : 26;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    // eased values the frame follows
    let turn = state.current.i; // which leader is in front, as a smooth number
    let world = state.current.inWorld ? 1 : 0; // 0 lobby … 1 inside a world
    let prog = 0; // 0 … LAST, through the stops
    let waveAt = performance.now() + 900;
    let shownI = state.current.i, shownWorld = state.current.inWorld;
    const want = { fog: new THREE.Color(), glow: new THREE.Color(), accent: new THREE.Color() };
    const cam = new THREE.Vector3(), tgt = new THREE.Vector3();
    const camPos = new THREE.Vector3(...CAM.lobby.slice(0, 3)), camTgt = new THREE.Vector3(...CAM.lobby.slice(3));

    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      const t = (now - t0) / 1000;
      const s = state.current;
      if (s.i !== shownI || s.inWorld !== shownWorld) {
        // a new leader in front, or in or out of a world: a wave hello
        if (s.i !== shownI || s.inWorld) waveAt = now + 450;
        for (let o = -3; o <= 3; o++) ensure(s.i + o);
        shownI = s.i;
        shownWorld = s.inWorld;
      }
      if (waveNow.current) {
        waveNow.current = false;
        waveAt = now + 150;
      }
      look.x += (look.tx - look.x) * 0.05;
      look.y += (look.ty - look.y) * 0.05;
      // ease the ring round the shorter way, the world in or out, and the stops
      turn += wrap(s.i - turn) * 0.09;
      world += ((s.inWorld ? 1 : 0) - world) * 0.07;
      prog += ((s.inWorld ? s.stop : 0) - prog) * 0.08;

      // the colours: the lobby's warm dark, or the leader's own world
      const w = s.inWorld ? LEADERS[s.i].world : LOBBY_WORLD;
      want.fog.set(w.bottom);
      want.glow.set(w.glow);
      want.accent.set(w.accent);
      fogColor.lerp(want.fog, 0.06);
      rim.color.lerp(want.glow, 0.06);
      fill.color.lerp(want.accent, 0.06);
      (beamMat.uniforms.color.value as THREE.Color).lerp(want.glow, 0.06);
      for (const m of glowMats) m.color.lerp(want.glow, 0.06);

      // where everyone stands
      const lineup = ss(4.4, 5, prog) * (1 - ss(5.3, 5.9, prog));
      const statement = ss(3.4, 4, prog) * (1 - ss(4.6, 5, prog));
      for (const sl of slots) {
        const d = wrap(sl.k - turn);
        const ad = Math.abs(d);
        const front = Math.max(0, 1 - ad);
        // the lobby: a gentle arc, the one in front on the podium, the rest floating
        const lx = d * 1.05, lz = -0.55 - Math.min(ad, 6) * 0.32 + front * 0.55, ly = 0.05 + Math.min(1, ad) * 0.42 + Math.sin(t * 1.2 + sl.k) * 0.04 * Math.min(1, ad);
        const lsc = 1 - Math.min(1, ad) * 0.34;
        // inside a world: the others fly up and away
        const wx = d * 3.2, wy = 3.4 + Math.min(ad, 4) * 0.3, wz = -5;
        const isCur = sl.k === s.i;
        let x = lx, y = ly, z = lz, sc = lsc;
        const wk = isCur ? 0 : world;
        x += (wx - x) * wk;
        y += (wy - y) * wk;
        z += (wz - z) * wk;
        sc += (0.3 - sc) * wk;
        // the line-up: everyone in one rising diagonal
        if (lineup > 0) {
          const j = wrap(sl.k - s.i);
          const lnx = j * 0.66, lny = 0.35 + j * 0.2, lnz = -1 - Math.abs(j) * 0.05;
          x += (lnx - x) * lineup;
          y += (lny - y) * lineup;
          z += (lnz - z) * lineup;
          sc += (0.62 - sc) * lineup;
        }
        if (isCur) y += Math.sin(t * 1.3) * 0.03 * (1 - lineup);
        sl.g.position.set(x, y, z);
        sl.g.scale.setScalar(sc);
        sl.g.rotation.y = (-d * 0.22) * (1 - world) + (isCur ? Math.sin(t * 0.45) * 0.18 : 0.3 * lineup);
        sl.g.visible = !!sl.toy && (ad < 6.5 || lineup > 0.05) && sc > 0.31;
        if (sl.toy) {
          const at = isCur ? (now - waveAt) / 1000 : -1;
          const wv = at > 0 ? ss(0, 0.35, at) * (1 - ss(2.3, 2.7, at)) : 0;
          sl.toy.update(t + sl.k * 0.37, { lookX: isCur && wv === 0 ? look.x : 0, lookY: isCur && wv === 0 ? look.y : 0, wave: wv });
        }
      }
      // the podium and the light are for the one in front; they step aside for the line-up
      const podOn = 1 - lineup;
      pod.position.y = -0.0 - lineup * 2.5;
      pod.visible = podOn > 0.05;
      beam.visible = halo.visible = lamp.visible = lampGlow.visible = podOn > 0.05;
      beamMat.uniforms.strength.value = 0.32 * podOn * (1 - statement * 0.4);

      // the camera, from stop to stop
      const k0 = Math.floor(prog), k1 = Math.min(LAST, k0 + 1), f = ss(0, 1, prog - k0);
      // on a phone the text takes the lower half: the figure stays framed as on the first stop, up top
      const camOf = (k: number) => (phone && k >= 1 && k <= 3 ? CAM.who : CAM[STEPS[k]]);
      const a = camOf(k0), b = camOf(k1);
      cam.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
      tgt.set(a[3] + (b[3] - a[3]) * f, a[4] + (b[4] - a[4]) * f, a[5] + (b[5] - a[5]) * f);
      cam.lerp(new THREE.Vector3(...CAM.lobby.slice(0, 3)), 1 - world);
      tgt.lerp(new THREE.Vector3(...CAM.lobby.slice(3)), 1 - world);
      if (phone) {
        cam.z *= 1.28;
        cam.y -= 0.12;
        tgt.y -= prog < 3.5 && world > 0.5 ? 0.62 : 0.42;
      }
      camPos.lerp(cam, 0.12);
      camTgt.lerp(tgt, 0.12);
      camera.position.set(camPos.x + look.x * 0.35, camPos.y - look.y * 0.12, camPos.z);
      camera.lookAt(camTgt);

      const pp = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let d = 0; d < DN; d++) {
        let y = pp.getY(d) + 0.0016;
        if (y > 2.9) y = 0;
        pp.setY(d, y);
      }
      pp.needsUpdate = true;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(later);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("click", onClick);
      renderer.domElement.removeEventListener("pointermove", onHover);
      renderer.dispose();
      el.innerHTML = "";
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const w = inWorld ? L.world : LOBBY_WORLD;
  const step = STEPS[stop];
  return (
    <div
      className={`mt ${inWorld ? "in" : "lobby"} at-${step}`}
      onClick={(ev) => (ev.target as HTMLElement).closest?.('a[href^="/office"]') && hit("office_click")}
      style={{ ["--top" as string]: w.top, ["--bottom" as string]: w.bottom, ["--glow" as string]: w.glow, ["--accent" as string]: w.accent }}>
      <div className="mt-world" aria-hidden="true" />
      {inWorld && stop <= 3 && <div className="mt-giant" aria-hidden="true" key={`g-${L.id}`}>{e.name}</div>}
      <div className="mt-fog" aria-hidden="true"><i /><i /><i /></div>
      <div className="mt-canvas" ref={host} />
      <header className="mt-top">
        {inWorld ? (
          <button type="button" className="mt-back" onClick={leave}>← All leaders</button>
        ) : (
          <a className="mt-logo" href="/" dangerouslySetInnerHTML={{ __html: `${LOGO}<span>Agent<b>Floor</b></span>` }} />
        )}
        <span className="mt-kick">{inWorld ? `${L.desk.toUpperCase()} · FLOOR ${L.floor}` : "MEET THE LEADERS"}</span>
        <a className="mt-enter" href="/office">Open the office</a>
      </header>

      {!inWorld && (
        <div className="mt-lobby" key={`l-${L.id}`}>
          <p className="mt-lobby-no">{String(i + 1).padStart(2, "0")} / {N}</p>
          <h2>{e.name}</h2>
          <p className="mt-lobby-desk">{L.desk}</p>
          <button type="button" className="mt-btn" onClick={enter}>Meet {e.name} →</button>
        </div>
      )}
      {!inWorld && (
        <div className="mt-arrows mt-side">
          <button type="button" aria-label="The leader before" onClick={() => pick(i - 1)}>←</button>
          <button type="button" aria-label="The next leader" onClick={() => pick(i + 1)}>→</button>
        </div>
      )}

      {inWorld && stop <= 3 && (
        <section className={`mt-copy ${step === "try" ? "wide" : ""}`} key={`c-${L.id}-${stop}`}>
          {step === "who" && (
            <>
              <p className="mt-no"><b>01</b> · MEET</p>
              <h1>{e.name}</h1>
              <p className="mt-role">{e.role}</p>
              <p className="mt-line">{L.line}</p>
              <button type="button" className="mt-link mt-share-link" onClick={() => setShare(true)}>
                Pick {e.name}? Share it →
              </button>
            </>
          )}
          {step === "makes" && (
            <>
              <p className="mt-no"><b>02</b> · WHAT YOU GET</p>
              <h1 className="mt-h-sm">{L.desk}</h1>
              <ol className="mt-makes">
                {L.makes.map((m, k) => (
                  <li key={k}><span>{String(k + 1).padStart(2, "0")}</span>{m}</li>
                ))}
              </ol>
            </>
          )}
          {step === "team" && (
            <>
              <p className="mt-no"><b>03</b> · THE TEAM</p>
              <h1 className="mt-h-sm">{team.length} people</h1>
              <ul className="mt-team">
                {team.slice(0, 8).map((m) => (
                  <li key={m.id}>
                    <img src={portrait(m.id, 64)} alt="" width={40} height={40} />
                    <span><b>{m.name}</b>{m.role}</span>
                  </li>
                ))}
              </ul>
              {team.length > 8 && <p className="mt-sub">+{team.length - 8} more</p>}
            </>
          )}
          {step === "try" && <StagePanel L={L} onShareResult={setShareResult} onGoTo={toTask} />}
        </section>
      )}
      {inWorld && stop <= 3 && (
        <nav className="mt-steps" aria-label={`About ${e.name}`}>
          {NAV.map((n) => (
            <button type="button" key={n.k} className={stop === n.k ? "on" : ""} onClick={() => setStop(n.k)} title={n.label}>
              <i>{n.icon}</i>
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
      )}

      {inWorld && step === "statement" && (
        <div className="mt-statement" key="st">
          <h2>One task.<br />Twelve desks.</h2>
          <p>Give Jason one sentence. You get one result back.</p>
        </div>
      )}
      {inWorld && step === "lineup" && (
        <div className="mt-lineup" key="ln">
          <p className="mt-no">CLICK ANYONE</p>
          <h2>Twelve desks, one office</h2>
        </div>
      )}
      {inWorld && step === "faq" && (
        <section className="mt-faq" key="fq">
          <h2>Questions</h2>
          {FAQ.map(([q, a], k) => (
            <div key={q} className={`mt-q ${faqOpen === k ? "open" : ""}`}>
              <button type="button" onClick={() => setFaqOpen(faqOpen === k ? -1 : k)}>{q}<span>{faqOpen === k ? "−" : "+"}</span></button>
              {faqOpen === k && <p>{a}</p>}
            </div>
          ))}
        </section>
      )}
      {inWorld && step === "join" && (
        <div className="mt-join" key="jn">
          <p className="mt-no">88 EMPLOYEES · 4 FLOORS · FREE</p>
          <h2>Step into the office</h2>
          <div className="mt-cta">
            <a className="mt-btn" href="/office">Open the office</a>
            <button type="button" className="mt-ghost" onClick={leave}>All leaders</button>
          </div>
        </div>
      )}

      {inWorld && (
        <>
          {/* the last stop has its own way back ("Back to all leaders") */}
          {stop < LAST && <button type="button" className="mt-down" onClick={() => go(1)}>Scroll ↓</button>}
          <div className="mt-progress" aria-hidden="true"><i style={{ width: `${((stop + 1) / STEPS.length) * 100}%` }} /></div>
        </>
      )}

      {/* a task given on a stage keeps going while you look around: a way back to it */}
      {(stage.status === "running" || stage.status === "done") && stage.leader && !(inWorld && step === "try" && stage.leader === L.id) && (
        <button type="button" className={`mt-pill ${stage.status}`} onClick={() => toTask(stage.leader!)}>
          <img src={portrait(stage.leader as keyof typeof TEAM_BY_ID, 48)} alt="" width={26} height={26} />
          {stage.status === "running"
            ? `Your task for ${TEAM_BY_ID[stage.leader as keyof typeof TEAM_BY_ID].name} · ${stage.steps.filter((x) => x.state !== "now").length} of ${stage.steps.length} done`
            : `Your result from ${TEAM_BY_ID[stage.leader as keyof typeof TEAM_BY_ID].name} is ready`}
          <span>→</span>
        </button>
      )}
      {share && <ShareCard L={L} onClose={() => setShare(false)} />}
      {shareResult && <ResultShare L={L} resultId={shareResult} onClose={closeShareResult} />}
      {!inWorld && <TodayCard onOpen={() => setTodayOpen(true)} onTry={tryToday} />}
      {todayOpen && <TodayModal onClose={closeToday} onTry={tryToday} />}
    </div>
  );
}
