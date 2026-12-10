// Inserted into the V64 renderer at build time so effects use its camera and draw order.
const worldDepth = (() => {
  let sky, lastWidth, lastHeight;
  const visibleBridges = [];
  const glow = document.createElement('canvas');
  glow.width = glow.height = 96;
  const brush = glow.getContext('2d');
  const falloff = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
  falloff.addColorStop(0, 'rgba(255,213,142,.32)');
  falloff.addColorStop(.4, 'rgba(248,205,139,.15)');
  falloff.addColorStop(1, 'rgba(248,205,139,0)');
  brush.fillStyle = falloff;
  brush.fillRect(0, 0, 96, 96);

  function lightPool(x, y, radius) {
    if (x < -radius || x > W + radius || y < -radius || y > H + radius) return;
    g.drawImage(glow, x - radius, y - radius / 2, radius * 2, radius);
  }

  function ground() {
    if (W !== lastWidth || H !== lastHeight) {
      sky = g.createLinearGradient(0, 0, W * .25, H);
      sky.addColorStop(0, 'rgba(213,226,211,.19)');
      sky.addColorStop(.52, 'rgba(229,219,186,.025)');
      sky.addColorStop(1, 'rgba(73,64,50,.095)');
      lastWidth = W;
      lastHeight = H;
    }
    g.save();
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    visibleBridges.length = 0;
    for (const object of worldVisible) {
      if (object.bridge) visibleBridges.push(object);
      if (object.facility === 'smith') {
        const foot = screen(object.x, object.y);
        lightPool(foot.x, foot.y, 58 * zoom);
      }
    }
    for (const npc of worldData?.npcAnchors || []) {
      if (npc.service !== 'shrine') continue;
      const foot = screen(npc.x, npc.y);
      lightPool(foot.x, foot.y, 78 * zoom);
    }
    g.restore();
  }

  // A shallow arch in world units brings feet up onto the painted bridge deck.
  function deckHeight(x, y) {
    for (const bridge of visibleBridges) {
      const dx = x - bridge.x, dy = y - bridge.y;
      const along = bridge.bridgeAxis === 'y' ? dy : dx;
      const across = bridge.bridgeAxis === 'y' ? dx : dy;
      const u = along / ((bridge.bridgeSpan || 5) / 2);
      if (Math.abs(u) < 1 && Math.abs(across) < 1.25) {
        return (1 - u * u) * Math.min(1, (1.25 - Math.abs(across)) * 3) * 6 * zoom;
      }
    }
    return 0;
  }

  function characterFoot(point, x, y) {
    point.y -= deckHeight(x, y);
    g.save();
    g.translate(point.x, point.y);
    g.scale(zoom, zoom);
    g.rotate(.29);
    // The longer penumbra falls away from the light in the upper left.
    ellipse(7, 0, 18, 4.8, 'rgba(57,53,44,.10)');
    ellipse(4, 0, 13, 3.6, 'rgba(57,53,44,.13)');
    ellipse(0, 0, 7, 2.8, 'rgba(45,42,36,.28)');
    g.restore();
  }
  return {ground, characterFoot, deckHeight};
})();
