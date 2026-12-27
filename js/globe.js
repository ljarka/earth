import { vertex, fragment, moon, unwrap } from './shaders.js';
import { toMatrix } from './math.js';

const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
export const DISTANCE = 2.62; // the distance the photograph was taken from, in Earth radii
const MOON_DISTANCE = 60;     // as seen from Earth: practically the whole near side

// Texture units
const [MAP, CLOUDS, LIGHTS, MOON, UPLOAD] = [0, 1, 2, 3, 4];

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

export class Globe {
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.busy = () => false;
    this.ready = 0;
    this.cover = 1; // how much of the clouds to show, 0..1
    this.time = 12; // seconds of cloud motion; at 12 the clouds sit exactly where the photograph has them
    this.real = 0;  // 0: moonlit night of the photograph, 1: real day and night
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.layers = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); this.load().catch(console.error); });
  }

  setup() {
    const gl = this.canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.layers = null;      // surface, clouds and lights
    this.liveClouds = null;  // today's clouds, once fetched
    this.moonMap = null;
    this.live = false;
    gl.bindVertexArray(gl.createVertexArray());
    this.earth = this.build(fragment);
    this.moon = this.build(moon);
    gl.useProgram(this.earth.program);
    gl.uniform1i(this.earth.at.uMap, MAP);
    gl.uniform1i(this.earth.at.uClouds, CLOUDS);
    gl.uniform1i(this.earth.at.uLights, LIGHTS);
    gl.useProgram(this.moon.program);
    gl.uniform1i(this.moon.at.uMap, MOON);
    gl.enable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Compiles a program and looks up its uniforms. */
  build(source) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (gl.isContextLost()) return { program, at: {} };
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('\n'));
    }
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      at[name] = gl.getUniformLocation(program, name);
    }
    return { program, at };
  }

  /** Shows a light version at once, then swaps in the sharp one. */
  async load() {
    await this.loadLevel(512);
    this.moonMap = await this.loadCube('moon-', 512, this.gl.RGBA8, this.gl.RGBA);
    this.show(MOON, this.moonMap);
    this.onChange();
    const weak = (navigator.deviceMemory || 8) < 4 || this.gl.getParameter(this.gl.MAX_CUBE_MAP_TEXTURE_SIZE) < 2048;
    await this.loadLevel(weak ? 1024 : 2048);
  }

  async loadLevel(size) {
    const { gl } = this;
    const layers = await Promise.all([
      this.loadCube('', size, gl.RGBA8, gl.RGBA),
      this.loadCube('clouds-', size, gl.R8, gl.RED),
      this.loadCube('lights-', size, gl.R8, gl.RED),
    ]);
    const old = this.layers;
    this.layers = layers;
    this.show(MAP, layers[0]);
    this.show(CLOUDS, this.live ? this.liveClouds : layers[1]);
    this.show(LIGHTS, layers[2]);
    old?.forEach((texture) => gl.deleteTexture(texture));
    this.onChange();
  }

  show(unit, texture) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
  }

  /** An empty cube map, left bound to the upload unit. */
  newCube(size, format) {
    const { gl } = this;
    const texture = gl.createTexture();
    this.show(UPLOAD, texture);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(size) + 1, format, size, size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_CUBE_MAP, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return texture;
  }

  async loadCube(prefix, size, internal, format) {
    const { gl } = this;
    const images = await Promise.all(FACES.map(async (face) => {
      const name = `${prefix}${face}-${size}.jpg`;
      const response = await fetch(`textures/${name}`);
      if (!response.ok) throw new Error(`${response.status} ${name}`);
      return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
    }));
    const texture = this.newCube(size, internal);
    for (const [i, image] of images.entries()) {
      // One face per frame, and none during a gesture, so the globe never stutters.
      do await nextFrame(); while (this.busy());
      this.show(UPLOAD, texture);
      gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, 0, 0, format, gl.UNSIGNED_BYTE, image);
      image.close();
    }
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    return texture;
  }

  /** Takes a flat world map of cloud cover and keeps it as the "live" cloud layer. */
  setLiveClouds(image) {
    const { gl } = this;
    const size = Math.min(1024, image.width / 4);
    const flat = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + UPLOAD);
    gl.bindTexture(gl.TEXTURE_2D, flat);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    image.close();

    const cube = this.newCube(size, gl.R8);
    const { program, at } = this.build(unwrap);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.useProgram(program);
    gl.uniform1i(at.uFlat, UPLOAD);
    gl.uniform1f(at.uSize, size);
    gl.viewport(0, 0, size, size);
    gl.scissor(0, 0, size, size);
    gl.disable(gl.BLEND);
    for (let face = 0; face < 6; face++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, cube, 0);
      gl.uniform1i(at.uFace, face);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(flat);
    gl.deleteProgram(program);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    if (this.liveClouds) gl.deleteTexture(this.liveClouds);
    this.liveClouds = cube;
    if (this.live) this.show(CLOUDS, cube);
  }

  /** Switches between the clouds of the photograph and today's. */
  useLiveClouds(live) {
    this.live = live && this.liveClouds !== null;
    if (this.layers) this.show(CLOUDS, this.live ? this.liveClouds : this.layers[1]);
  }

  /**
   * Draws both bodies. Each has a `turn` quaternion, a `disc` {x, y, radius} in CSS pixels and a
   * `sun` direction in its own coordinates; the smaller one goes behind.
   * @param scale device pixels per CSS pixel
   */
  draw(earth, moonBody, scale) {
    const { gl, canvas } = this;
    if (!this.layers) return;
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height);
    gl.scissor(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const drawEarth = () => {
      const { at } = this.begin(this.earth, earth, DISTANCE, height, scale);
      gl.uniform1f(at.uCover, this.cover);
      gl.uniform1f(at.uTime, this.time);
      gl.uniform1f(at.uFlow, this.live ? 0 : 1);
      gl.uniform1f(at.uReal, this.real);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const drawMoon = () => {
      if (!this.moonMap) return;
      this.begin(this.moon, moonBody, MOON_DISTANCE, height, scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const order = earth.disc.radius > moonBody.disc.radius ? [drawMoon, drawEarth] : [drawEarth, drawMoon];
    order.forEach((draw) => draw());
  }

  begin(shader, { turn, disc, sun }, distance, height, scale) {
    const { gl } = this;
    const { at } = shader;
    const x = disc.x * scale;
    const y = height - disc.y * scale;
    const radius = disc.radius * scale;
    const reach = Math.ceil(radius * 1.2); // skip the empty sky
    const m = toMatrix(turn);
    gl.useProgram(shader.program);
    gl.scissor(Math.floor(x - reach), Math.floor(y - reach), reach * 2, reach * 2);
    gl.uniformMatrix3fv(at.uTurn, false, m);
    gl.uniform2f(at.uCenter, x, y);
    gl.uniform1f(at.uRadius, radius);
    gl.uniform1f(at.uDistance, distance);
    gl.uniform1f(at.uReady, this.ready);
    gl.uniform3f(at.uSun, ...[0, 1, 2].map((i) => m[i] * sun[0] + m[i + 3] * sun[1] + m[i + 6] * sun[2]));
    return shader;
  }
}
