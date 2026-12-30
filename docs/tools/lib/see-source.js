function decimal(value, label) {
  const text = String(value).trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)
      || !Number.isFinite(Number(text))) throw new Error(label + 'を数値で入力してください。');
  const number = Number(text).toString();
  return /[.e]/.test(number) ? number : number + '.0';
}

function eventsLiteral(value) {
  if (value === null) return 'nil';
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)
      || BigInt(value) > 18446744073709551615n) {
    throw new Error('事象数を 0 以上の整数で入力してください。');
  }
  return JSON.stringify(value);
}

export function makeSweepSource(points, confidence, tilt = null) {
  const lines = ['points = ['];
  for (const point of points) {
    const energy = decimal(point.energy_mev, 'エネルギー');
    const fluence = decimal(point.fluence_cm2, 'フルエンス');
    lines.push('  Radiation::SEE.point(energy_mev: ' + energy + ', fluence_cm2: '
      + fluence + ', events: ' + eventsLiteral(point.events) + '),');
  }
  lines.push(']');
  const sweep = 'Radiation::SEE.sweep(points, confidence: ' + decimal(confidence, '信頼水準') + ')';
  if (!tilt) return [...lines, sweep, ''].join('\n');
  lines.push('sweep = ' + sweep, 'tilt = Radiation::SEE.tilt(',
    '  let_mev_cm2_mg_si: ' + decimal(tilt.let_mev_cm2_mg_si, 'LET') + ',',
    '  beam_fluence_cm2: ' + decimal(tilt.beam_fluence_cm2, 'ビームフルエンス') + ',',
    '  angle_deg: ' + decimal(tilt.angle_deg, '角度') + ')',
    'Radiation::SEE.with_tilt(sweep, tilt)', '');
  return lines.join('\n');
}
