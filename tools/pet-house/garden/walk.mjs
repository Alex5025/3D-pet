// 1 到 6 是踏石，7 撥草，8 台前，9 台緣，10 休息。傘由 0 撐開、1 收合到 2 入筒。
const toward = (value, end, distance) => value + Math.sign(end - value) * Math.min(Math.abs(end - value), distance);
export function start() {
  return { point: 1, destination: 1, shade: 0, target: 0 };
}

export function visit(state, point) {
  state.destination = point;
}

export function umbrella(state, target) {
  state.target = target;
}

export function advance(state, dt, walkSeconds, foldSeconds, detachSeconds) {
  // 靠後方收納，和前側的上台、休息動線分開。反向操作也必須先插回傘座才能撐開。
  const { shade, target } = state;
  if (shade > 1 || (shade === 1 && target === 2)) {
    state.shade = toward(shade, Math.max(1, target), dt / detachSeconds);
  } else {
    state.shade = toward(shade, Math.min(1, target), dt / foldSeconds);
  }
  state.point = toward(state.point, state.destination, dt * 9 / walkSeconds);
}
