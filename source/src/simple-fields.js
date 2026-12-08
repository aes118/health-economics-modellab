/* Numeric display and entry in the model's simple editors. */
(function (global) {
  'use strict';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);
  const literal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  function env(project, cycle = 0, dt = project.settings?.cycleLength || 1) {
    const values = Object.create(null);
    for (const p of project.parameters || []) values[p.name] = Number(p.value);
    return Object.assign(values, {cycle, t:Math.max(0, cycle - 1) * Number(dt), dt:Number(dt)});
  }

  function input(raw, {label, percent = false, env = {}, attrs = '', scale = 1}) {
    const factor = percent ? 100 : Number(scale);
    const source = String(raw ?? '').trim();
    let display = '', hint = '';
    if (source) {
      try {
        const value = global.ModelEngine.evaluateExpression(source, env) * factor;
        if (Number.isFinite(value)) display = String(Number(value.toPrecision(14)));
      } catch (_) { /* An unfinished input still needs an editable field. */ }
      if (!literal.test(source)) hint = 'Saved expression: ' + source + '. Editing this field replaces that expression here.';
    }
    return '<input type="text" inputmode="decimal" autocomplete="off" aria-label="'+esc(label)+
      '" data-scale="'+esc(factor)+'" data-original-display="'+esc(display)+'" value="'+esc(display)+'" '+
      (hint?'title="'+esc(hint)+'" ':'')+attrs+'>';
  }

  function read(el) {
    const value = el.value.trim();
    if (!literal.test(value)) return null;
    const number = Number(value) / Number(el.dataset.scale || 1);
    return Number.isFinite(number) ? String(Number(number.toPrecision(15))) : null;
  }

  function rejected(control, message) {
    control.dispatchEvent(new CustomEvent('model-edit-rejected', {bubbles:true, detail:message}));
  }
  global.SimpleFields = {esc, env, input, read, rejected};
})(typeof window === 'undefined' ? globalThis : window);
