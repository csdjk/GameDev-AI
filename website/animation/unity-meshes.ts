import * as T from "three";
import { readUnityMesh } from "../unity-assets/mesh";
import { previewSurface, staticObject } from "./object";
import type { LibraryModel } from "./types";

const base = import.meta.env.BASE_URL + "unity-assets/";
const unity = "0000000000000000e000000000000000_";
const cornell = "32138bdabefc9a44fa83f98d3b139d10_";
const replayFiles: readonly string[] | null = import.meta.env.GAMEDEV_REPLAY_FILES;

// One entry per public binary, even when a mesh appears in several scenes.
// Scene transforms, animated materials and withheld source assets stay out.
type Options = { turn?: "x" | "y"; sprite?: string };
function mesh(id: string, zh: string, en: string, file: string, options: Options = {}): LibraryModel | undefined {
  if (replayFiles && (!replayFiles.includes("unity-assets/meshes/" + file + ".bin") ||
    (options.sprite && !replayFiles.includes("unity-assets/textures/" + options.sprite)))) return;
  return {
    id: "mesh-" + id, zh, en, group: "mesh", motions: [],
    async create() {
      const response = await fetch(base + "meshes/" + file + ".bin");
      if (!response.ok) throw new Error(`Unity mesh ${id}: HTTP ${response.status}`);
      const geometry = readUnityMesh(await response.arrayBuffer());
      let map: T.Texture | undefined;
      try {
        if (options.sprite) {
          map = await new T.TextureLoader().loadAsync(base + "textures/" + options.sprite);
          map.colorSpace = T.SRGBColorSpace;
        }
      } catch (error) {
        geometry.dispose();
        throw error;
      }
      const surface = map ? new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false }) : previewSurface();
      surface.side = T.DoubleSide;
      const root = new T.Mesh(geometry, surface);
      root.name = en;
      root.castShadow = root.receiveShadow = !map;
      // Only rotate the preview object. Several FBX files are Z-up and a few
      // planar meshes would otherwise lie flush with the studio floor.
      if (options.turn) root.rotation[options.turn] = Math.PI / 2;
      const bounds = new T.Box3().setFromObject(root);
      const size = bounds.getSize(new T.Vector3());
      const scale = 2.4 / Math.max(size.x, size.y, size.z);
      root.scale.setScalar(scale);
      bounds.getCenter(root.position).setY(bounds.min.y).multiplyScalar(-scale);
      root.updateMatrixWorld();
      return staticObject(root);
    },
  };
}

export const unityMeshes: readonly LibraryModel[] = [
  mesh("bunny", "低模兔子", "Low-poly bunny", "3d7b56041659f3b4aa9e285d2df107ee_-2432090755550338912"),
  mesh("dragon", "龙雕", "Dragon", "ff05beef365db494c938794d657a3da1_-6053382344825935911", { turn: "y" }),
  mesh("teapot", "茶壶", "Teapot", "354198794248843da8555877937ee568_4300000", { turn: "x" }),
  mesh("jacket", "夹克", "Jacket", "75835b70942f67841978e84e88859831_7605792779696668132", { turn: "y" }),
  mesh("cloth", "垂布", "Drape", "a795952634282a2499066d070681e3aa_-8884592712571033611"),
  mesh("knot", "扭结", "Knot", "26394be4910234f97ae9019b7ca73982_4300000"),
  mesh("material-ball", "材质球", "Material ball", "922982b0da48aa442850f00e4d810c6c_6467769613007148272"),
  mesh("mitsuba-2", "Mitsuba 材质球 · 部件 2", "Mitsuba · part 2", "c2d5127c6ac47b646bf11ba78e695330_-7969978266939365281"),
  mesh("mitsuba-3", "Mitsuba 材质球 · 部件 3", "Mitsuba · part 3", "c2d5127c6ac47b646bf11ba78e695330_-5582133695706433325"),
  mesh("diamond", "圆钻", "Round diamond", "561b7227b5ac1b94998a9cce43880724_2401994324257950250", { turn: "x" }),
  mesh("trillion", "三角钻", "Trillion cut", "6a3701a37620f7442b9a54c039c48dd7_2227569821401017621"),
  mesh("pyramid", "棱锥宝石", "Pyramid gem", "520a3173965df2541b370e50b5253b5b_13562882237320842"),
  mesh("buoy", "救生圈", "Life buoy", "6784c203b155a164c97a2dac0820ffc4_4300000"),
  mesh("log", "浮木", "Floating log", "4f93b60e5a388934cba3a499f0147151_4300000"),
  mesh("shoreline", "池岸", "Pond shore", "48a7af9726b098c4593b67b5e46067b7_4300002", { turn: "x" }),
  mesh("wave", "水波环", "Wave ring", "b16adbb0427f96d42be171661cfd05ac_5098300470219818253", { turn: "x" }),
  mesh("beam-base", "能量束底座", "Beam base", "9c7ceb30238b1814d83e674db16d3b63_4300000"),
  mesh("beam-cap", "能量束半球", "Beam dome", "2550f0e0c9cce9c468080fa3b30d0b5c_4300000"),
  mesh("beam-column-c", "能量束柱 C", "Beam column C", "072f6016687ee004fb2717de1377f89e_4300000", { turn: "x" }),
  mesh("beam-column-2", "能量束柱 2", "Beam column 2", "d01fa41f75c91954e941e64d96597132_4300000", { turn: "x" }),
  mesh("beam-column-4", "能量束柱 4", "Beam column 4", "92d9f830aea8ef54cb11cf08f35fa3d9_4300000", { turn: "x" }),
  mesh("cornell-box", "康奈尔盒 · 矮箱", "Cornell · short box", cornell + "2590118179266072605"),
  mesh("cornell-back", "康奈尔盒 · 后墙", "Cornell · back wall", cornell + "-22815272755405426"),
  mesh("cornell-left", "康奈尔盒 · 左墙", "Cornell · left wall", cornell + "-3277506573345363671"),
  mesh("cornell-right", "康奈尔盒 · 右墙", "Cornell · right wall", cornell + "-8094516040767023761", { turn: "y" }),
  mesh("cornell-floor", "康奈尔盒 · 地板", "Cornell · floor", cornell + "-7513297493162946847", { turn: "x" }),
  mesh("cornell-ceiling", "康奈尔盒 · 顶板", "Cornell · ceiling", cornell + "6484118833445338268", { turn: "x" }),
  mesh("cube", "Unity 立方体", "Unity cube", unity + "10202"),
  mesh("cylinder", "Unity 圆柱体", "Unity cylinder", unity + "10206"),
  mesh("sphere", "Unity 球体", "Unity sphere", unity + "10207"),
  mesh("capsule", "Unity 胶囊体", "Unity capsule", unity + "10208"),
  mesh("plane", "Unity 平面", "Unity plane", unity + "10209", { turn: "x" }),
  mesh("quad", "Unity 四边形", "Unity quad", unity + "10210"),
  mesh("window", "窗户精灵", "Window sprite", "sprite_a009072bced57054d88fe7cf25245ffd_21300000", {
    sprite: "a009072bced57054d88fe7cf25245ffd_2800000.jpg",
  }),
  mesh("background", "背景精灵", "Background sprite", "sprite_b41e5528beb70aa4892e385644c36fba_21300000", {
    sprite: "b41e5528beb70aa4892e385644c36fba_2800000.png",
  }),
].filter(item => item !== undefined);
