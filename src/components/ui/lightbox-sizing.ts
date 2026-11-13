export interface BoxSize {
  width: number;
  height: number;
}

export function computeFittedLightboxSize(
  container: BoxSize,
  natural: BoxSize,
  scale: number,
): BoxSize | null {
  if (
    container.width <= 0 ||
    container.height <= 0 ||
    natural.width <= 0 ||
    natural.height <= 0 ||
    !Number.isFinite(scale) ||
    scale <= 0
  ) {
    return null;
  }

  const fitRatio = Math.min(
    container.width / natural.width,
    container.height / natural.height,
  );

  return {
    width: Math.max(1, Math.floor(natural.width * fitRatio * scale)),
    height: Math.max(1, Math.floor(natural.height * fitRatio * scale)),
  };
}
