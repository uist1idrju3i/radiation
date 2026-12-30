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
  const count = BigInt(value);
  return count <= BigInt(Number.MAX_SAFE_INTEGER) ? count.toString() : JSON.stringify(value);
}

export function makeSweepSource(points, confidence, tilt = null, weibull = null) {
  const lines = ['Radiation::SEE.new(confidence: ' + decimal(confidence, '信頼水準') + ') do |see|'];
  for (const point of points) {
    const energy = decimal(point.energy_mev, 'エネルギー');
    const fluence = decimal(point.fluence_cm2, 'フルエンス');
    lines.push('  see.point(energy_mev: ' + energy + ', fluence_cm2: '
      + fluence + ', events: ' + eventsLiteral(point.events) + ')');
  }
  if (tilt) lines.push('  see.tilt(',
    '    let_mev_cm2_mg_si: ' + decimal(tilt.let_mev_cm2_mg_si, 'LET') + ',',
    '    beam_fluence_cm2: ' + decimal(tilt.beam_fluence_cm2, 'ビームフルエンス') + ',',
    '    angle_deg: ' + decimal(tilt.angle_deg, '角度') + ')');
  if (weibull === 'fit') lines.push('  see.fit_weibull');
  else if (weibull) lines.push('  see.weibull(',
    '    sigma_sat_cm2: ' + decimal(weibull.sigma_sat_cm2, '飽和断面積') + ',',
    '    e_th_mev: ' + decimal(weibull.e_th_mev, 'しきいエネルギー') + ',',
    '    w_mev: ' + decimal(weibull.w_mev, '幅') + ',',
    '    s: ' + decimal(weibull.s, '形状係数') + ')');
  return [...lines, 'end', ''].join('\n');
}
