import { useEffect, useRef, useState } from 'react'
import { Download, Grid3x3, Move3d, RotateCw, Trash2 } from 'lucide-react'

export const isModel = (name: string) => /\.(stl|obj|gltf|glb)$/i.test(name)

/** A rotatable 3D viewer for .stl, .obj, .gltf and .glb files. */
export function Model3D({ blob, name, onRemove }: { blob: Blob; name: string; onRemove: () => void }) {
  const host = useRef<HTMLDivElement>(null), api = useRef<{ reset: () => void; spin: (v: boolean) => void; wire: (v: boolean) => void; grid: (v: boolean) => void } | null>(null)
  const [info, setInfo] = useState('Loading 3D…'), [spin, setSpin] = useState(false), [wire, setWire] = useState(false), [grid, setGrid] = useState(true), [err, setErr] = useState('')
  useEffect(() => {
    let dead = false, cleanup = () => { /* set below */ }
    ;(async () => {
      const THREE = await import('three'), { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
      const el = host.current!; if (dead) return
      const w = () => el.clientWidth || 600, H = 360
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w(), H); el.appendChild(renderer.domElement)
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, w() / H, 0.01, 10000)
      scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.1)); const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(3, 5, 4); scene.add(dl)
      const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = true
      let obj: import('three').Object3D, tris = 0
      const ext = name.toLowerCase().split('.').pop()
      const grey = () => new THREE.MeshStandardMaterial({ color: 0x9aa4b8, metalness: 0.15, roughness: 0.6 })
      try {
        if (ext === 'stl') { const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js'); const g = new STLLoader().parse(await blob.arrayBuffer()); g.computeVertexNormals(); obj = new THREE.Mesh(g, grey()) }
        else if (ext === 'obj') { const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'); obj = new OBJLoader().parse(await blob.text()); obj.traverse(o => { const m = o as import('three').Mesh; if (m.isMesh && !(m.material as import('three').Material)?.name) m.material = grey() }) }
        else { const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'); const buf = await blob.arrayBuffer(); obj = await new Promise((res, rej) => new GLTFLoader().parse(buf, '', g => res(g.scene), rej)) }
      } catch (e) { setErr('Could not read this model: ' + ((e as Error).message || 'unsupported file') + (ext === 'gltf' ? ' (a .gltf that points to separate .bin or image files will not load; export it as .glb instead)' : '')); renderer.dispose(); return }
      if (dead) return
      scene.add(obj); obj.traverse(o => { const m = o as import('three').Mesh; if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 })
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3()), r = Math.max(size.x, size.y, size.z) || 1
      obj.position.sub(ctr); const floor = -size.y / 2
      const gridH = new THREE.GridHelper(r * 2.4, 20, 0x667, 0x334); gridH.position.y = floor; scene.add(gridH)
      const reset = () => { cam.position.set(r * 1.4, r * 1.0, r * 1.6); cam.near = r / 100; cam.far = r * 100; cam.updateProjectionMatrix(); ctl.target.set(0, 0, 0); ctl.update() }
      reset(); setInfo(`${Math.round(tris).toLocaleString()} triangles · ${size.x.toPrecision(3)} × ${size.y.toPrecision(3)} × ${size.z.toPrecision(3)} units`)
      api.current = { reset, spin: v => { ctl.autoRotate = v; ctl.autoRotateSpeed = 2 }, grid: v => { gridH.visible = v },
        wire: v => obj.traverse(o => { const m = o as import('three').Mesh; if (m.isMesh) [m.material].flat().forEach(x => { (x as import('three').MeshStandardMaterial).wireframe = v }) }) }
      let raf = 0; const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam) }; loop()
      const ro = new ResizeObserver(() => { renderer.setSize(w(), H); cam.aspect = w() / H; cam.updateProjectionMatrix() }); ro.observe(el)
      cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); renderer.domElement.remove() }
    })()
    return () => { dead = true; cleanup() }
  }, [blob, name])
  const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click() }
  return <div className="m3d">
    <div className="m3d-bar"><Move3d size={14} /><b>{name}</b><span className="muted small">{info}</span><span style={{ flex: 1 }} />
      <button className={spin ? 'on' : ''} title="Auto-rotate" onClick={() => { setSpin(!spin); api.current?.spin(!spin) }}><RotateCw size={14} /></button>
      <button className={wire ? 'on' : ''} title="Wireframe" onClick={() => { setWire(!wire); api.current?.wire(!wire) }}>Mesh</button>
      <button className={grid ? 'on' : ''} title="Floor grid" onClick={() => { setGrid(!grid); api.current?.grid(!grid) }}><Grid3x3 size={14} /></button>
      <button title="Reset view" onClick={() => api.current?.reset()}>Reset</button>
      <button title="Download" onClick={dl}><Download size={14} /></button>
      <button title="Remove" onClick={onRemove}><Trash2 size={14} /></button></div>
    {err ? <p className="err" style={{ padding: 10 }}>{err}</p> : <div ref={host} className="m3d-view" />}
    <div className="muted small" style={{ padding: '2px 10px 6px' }}>Drag to rotate · scroll or pinch to zoom · right-drag to move</div>
  </div>
}
