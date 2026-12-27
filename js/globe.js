import { vertex, fragment } from './shaders.js';
import { toMatrix } from './math.js';

const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
export const DISTANCE = 2.62; // the distance the photograph was taken from, in Earth radii

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

export class Globe {
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.busy = () => false;
    this.ready = 0;
    this.cover = 1; // how much of the clouds to show, 0..1
    this.time = 12; // seconds of cloud motion; at 12 the clouds sit exactly where the photograph has them
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.layers = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); this.load().catch(console.error); });
  }

  setup() {
    const gl = this.canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('\n'));
    }
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    this.uniforms = Object.fromEntries(['uTurn', 'uCenter', 'uRadius', 'uDistance', 'uReady', 'uMap', 'uClouds', 'uCover', 'uTime']
      .map((name) => [name, gl.getUniformLocation(program, name)]));
    gl.uniform1i(this.uniforms.uMap, 0);
    gl.uniform1i(this.uniforms.uClouds, 1);
    gl.enable(gl.SCISSOR_TEST);
  }

  /** Shows a light version at once, then swaps in the sharp one. */
  async load() {
    await this.loadLevel(512);
    const weak = (navigator.deviceMemory || 8) < 4 || this.gl.getParameter(this.gl.MAX_CUBE_MAP_TEXTURE_SIZE) < 2048;
    await this.loadLevel(weak ? 1024 : 2048);
  }

  async loadLevel(size) {
    const { gl } = this;
    const layers = await Promise.all([
      this.loadCube('', size, gl.RGBA8, gl.RGBA),
      this.loadCube('clouds-', size, gl.R8, gl.RED),
    ]);
    layers.forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    });
    this.layers?.forEach((texture) => gl.deleteTexture(texture));
    this.layers = layers;
    this.onChange();
  }

  async loadCube(prefix, size, internal, format) {
    const { gl } = this;
    const images = await Promise.all(FACES.map(async (face) => {
      const name = `${prefix}${face}-${size}.jpg`;
      const response = await fetch(`textures/${name}`);
      if (!response.ok) throw new Error(`${response.status} ${name}`);
      return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
    }));
    const texture = gl.createTexture();
    const bind = () => {
      gl.activeTexture(gl.TEXTURE2); // units 0 and 1 are on screen, unit 2 is for uploads
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    };
    bind();
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(size) + 1, internal, size, size);
    for (const [i, image] of images.entries()) {
      // One face per frame, and none during a gesture, so the globe never stutters.
      do await nextFrame(); while (this.busy());
      bind();
      gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, 0, 0, format, gl.UNSIGNED_BYTE, image);
      image.close();
    }
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_CUBE_MAP, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return texture;
  }

  /** @param view {x, y, radius} of the disc in CSS pixels; scale is device pixels per CSS pixel. */
  draw(turn, view, scale) {
    const { gl, canvas, uniforms } = this;
    if (!this.layers) return;
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const x = view.x * scale;
    const y = height - view.y * scale;
    const radius = view.radius * scale;
    gl.viewport(0, 0, width, height);
    gl.scissor(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const reach = Math.ceil(radius * 1.2); // skip the empty sky
    gl.scissor(Math.floor(x - reach), Math.floor(y - reach), reach * 2, reach * 2);
    gl.uniformMatrix3fv(uniforms.uTurn, false, toMatrix(turn));
    gl.uniform2f(uniforms.uCenter, x, y);
    gl.uniform1f(uniforms.uRadius, radius);
    gl.uniform1f(uniforms.uDistance, DISTANCE);
    gl.uniform1f(uniforms.uReady, this.ready);
    gl.uniform1f(uniforms.uCover, this.cover);
    gl.uniform1f(uniforms.uTime, this.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
