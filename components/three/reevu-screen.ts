/**
 * Reevu has no public site and no screenshot yet, so its screen is drawn:
 * a tall review dashboard in the site palette (shapes, not invented numbers),
 * tall enough to scroll like the real captures. `k` is the resolution, 1 for 1200 x 2600.
 */
export function drawReevu(k: number) {
  const W = 1200, H = 2600;
  const c = document.createElement("canvas");
  c.width = W * k;
  c.height = H * k;
  const g = c.getContext("2d");
  if (!g) return c;
  g.scale(k, k);
  const round = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  };
  const star = (cx: number, cy: number, on: boolean) => {
    g.fillStyle = on ? "#E0703A" : "#DBDFD9";
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const rad = k % 2 ? 7 : 16;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.fill();
  };
  const lines = (x: number, y: number, widths: number[], color = "#DBDFD9") =>
    widths.forEach((w, i) => round(x, y + i * 24, w, 12, 6, color));

  g.fillStyle = "#F4F1E8";
  g.fillRect(0, 0, W, H);
  round(0, 0, 230, H, 0, "#595F3E");
  g.fillStyle = "#EDE8DC";
  g.font = "700 40px system-ui, sans-serif";
  g.fillText("Reevu", 40, 80);
  for (let i = 0; i < 7; i++) round(40, 150 + i * 62, i === 1 ? 150 : 120, 22, 11, i === 1 ? "#E0703A" : "rgba(237,232,220,0.35)");

  g.fillStyle = "#13180A";
  g.font = "600 34px system-ui, sans-serif";
  g.fillText("Business panel", 280, 80);
  round(900, 50, 250, 44, 22, "#DBDFD9");

  // rating cards
  for (let i = 0; i < 3; i++) {
    round(280 + i * 300, 130, 270, 150, 20, "#FFFFFF");
    round(305 + i * 300, 160, 110, 16, 8, "#C2B396");
    for (let s = 0; s < 5; s++) star(320 + i * 300 + s * 40, 230, s < 4 - (i % 2));
  }
  // trend chart
  round(280, 310, 570, 440, 20, "#FFFFFF");
  const bars = [0.35, 0.5, 0.42, 0.66, 0.58, 0.8, 0.72, 0.9];
  bars.forEach((b, i) => round(320 + i * 62, 700 - b * 320, 38, b * 320, 10, i === bars.length - 1 ? "#738B54" : "#959D69"));
  round(880, 310, 270, 440, 20, "#FFFFFF");
  for (let i = 0; i < 5; i++) {
    round(905, 340 + i * 82, 44, 44, 22, i % 2 ? "#C2B396" : "#959D69");
    lines(965, 346 + i * 82, [150, 110], "#595F3E");
  }

  // recent reviews
  g.fillStyle = "#13180A";
  g.font = "600 30px system-ui, sans-serif";
  g.fillText("Recent reviews", 280, 820);
  for (let i = 0; i < 6; i++) {
    const y = 860 + i * 170;
    round(280, y, 870, 150, 20, "#FFFFFF");
    round(305, y + 25, 56, 56, 28, i % 2 ? "#C2B396" : "#959D69");
    lines(380, y + 30, [180, 120], "#595F3E");
    for (let s = 0; s < 5; s++) star(1000 + s * 30, y + 45, s < 5 - (i % 3));
    lines(305, y + 100, [760, 540]);
  }

  // moderation queue (super admin)
  g.fillStyle = "#13180A";
  g.fillText("Moderation queue", 280, 1920);
  for (let i = 0; i < 4; i++) {
    const y = 1960 + i * 150;
    round(280, y, 870, 130, 20, "#FFFFFF");
    lines(305, y + 30, [420, 300]);
    round(900, y + 40, 100, 44, 22, "#738B54");
    round(1015, y + 40, 110, 44, 22, "#EDE8DC");
  }
  return c;
}
