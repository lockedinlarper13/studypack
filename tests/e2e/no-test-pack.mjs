// These tests count packs, so the test pack stays off the list here. camera.mjs checks that it appears.
export const noTestPack = async (context) => { await context.addInitScript(() => { try { localStorage.setItem('test-pack', 'added'); } catch {} }); return context; };
