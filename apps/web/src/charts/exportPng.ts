import type uPlot from "uplot";

/** Download the plot canvas as a PNG on a white background, with a caption line. */
export function savePlotPng(plot: uPlot, fileStem: string, caption: string): void {
  const source = plot.ctx.canvas;
  const band = 28;
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height + band;
  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, band);
  context.fillStyle = "#142226";
  context.font = "14px Avenir Next, Segoe UI, sans-serif";
  context.fillText(caption, 8, 19);
  const anchor = document.createElement("a");
  anchor.href = canvas.toDataURL("image/png");
  anchor.download = `${fileStem}-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.png`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}
