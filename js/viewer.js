export const viewer = () => `<model-viewer camera-controls touch-action="pan-y" shadow-intensity="1" tone-mapping="neutral" exposure="1.1" camera-orbit="0deg 52deg auto" interaction-prompt="none" ar ar-modes="webxr quick-look" ar-scale="fixed" ar-placement="floor" alt="3D model of the dish at real size"><span slot="ar-button"></span><span slot="progress-bar"></span></model-viewer>`;

// Fills a <model-viewer>; ignores a slow build that a newer one has overtaken. The 3D library loads on first use.
export async function showModel(mv, dish){
  const run = mv._run = (mv._run || 0) + 1;
  const [{ buildModel }] = await Promise.all([import('./model.js'), import('https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js')]);
  const url = await buildModel(dish);
  if (run !== mv._run || !mv.isConnected) return URL.revokeObjectURL(url);
  mv.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
  mv.src = url;
}
