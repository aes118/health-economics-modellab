/* The single-page tree editor uses Pathways for selection and structural edits. */
(function (global) {
  'use strict';

  const escape = value => global.SimpleFields.esc(value);
  const kind = { chance: 'Chance event', decision: 'Decision', terminal: 'Outcome', markov: 'Markov cohort' };
  const button = (action, label, id = '') =>
    '<button type="button" class="btn small" data-pw-action="' + action + '"' +
    (id ? ' data-pw-target="' + escape(id) + '"' : '') + '>' + escape(label) + '</button>';

  function ownerAttributes(owner, key) {
    return 'data-pw-owner="' + escape(owner.id) + '" data-pw-field="' + key + '"';
  }

  function nameField(owner, key, label) {
    return '<input type="text" autocomplete="off" aria-label="' + escape(label) + '" ' +
      ownerAttributes(owner, key) + ' value="' + escape(owner.name) + '">';
  }

  function numberField(owner, key, label, project) {
    return global.SimpleFields.input(owner[key] ?? '0', {
      label, percent: key === 'prob', env: global.SimpleFields.env(project),
      attrs: ownerAttributes(owner, key)
    });
  }

  function strategyControls(project, selected) {
    return '<div class="simple-strategy-actions"><details data-pw-details="strategy"><summary>Strategy settings</summary><div class="pw-fields">' +
      '<label class="pw-field">Strategy name' + nameField(selected, 'strategyName', 'Strategy name') + '</label>' +
      '<label class="pw-field">Initial cost (' + escape(project.settings.currency) + ')' +
      numberField(selected, 'initialCost', 'Initial strategy cost (' + project.settings.currency + ')', project) + '</label></div>' +
      (project.strategies.length > 1 ? button('delete-strategy', 'Remove strategy') : '') + '</details></div>';
  }

  const percent = value => Number.isFinite(value) ? Number((value * 100).toPrecision(9)) + '%' : '—';

  function totalLabel(status, parent) {
    if (!status || !parent.children.length) return 'Add a branch.';
    if (status.ok) return 'Total 100%';
    if (/^Branch probabilities total /.test(status.message)) {
      const sum = Array.from(status.values.values()).reduce((acc, n) => acc + n, 0);
      return 'Total ' + percent(sum) + ' · Branch probabilities must total 100%.';
    }
    return status.message;
  }

  function probabilityCell(node, status, project) {
    if (String(node.prob).trim().toLowerCase() === 'auto') {
      return '<output data-pw-remainder="' + escape(node.id) + '" aria-label="Remaining probability for ' +
        escape(node.name) + '">' + percent(status?.values.get(node.id)) + '</output> <small>Remainder</small>';
    }
    return numberField(node, 'prob', 'Probability (%) for ' + node.name, project);
  }

  function outcomeCell(node, project, unit) {
    if (node.payoffMode !== 'utility') return numberField(node, 'effect', unit + ' for ' + node.name, project);
    const utility = project.settings.outcome === 'lifeYears' ? '' : '<label class="pw-field">Utility' +
      numberField(node, 'utility', 'Utility for ' + node.name, project) + '</label>';
    return '<div class="pw-fields">' + utility + '<label class="pw-field">Years' +
      numberField(node, 'years', 'Years in ' + node.name, project) + '</label></div>';
  }

  function branchTable(project, rows, parent, status, selectedId, symbol) {
    const chance = parent?.type === 'chance';
    const anyOutcome = rows.some(n => n.type === 'terminal');
    const unit = global.ModelEngine.outcomeLabel(project);
    const currency = project.settings.currency;
    return '<div class="simple-table-wrap"><table><thead><tr><th scope="col">Branch</th>' +
      (chance ? '<th scope="col">Probability (%)</th>' : '') +
      (anyOutcome ? '<th scope="col">Cost (' + escape(currency) + ')</th><th scope="col">' + escape(unit) + '</th>' : '') +
      '<th scope="col">Next step</th></tr></thead><tbody>' + rows.map(node => {
        const terminal = node.type === 'terminal';
        const next = terminal ? button('split-chance', 'Add chance event', node.id) :
          '<button type="button" class="pw-link" data-pw-jump="' + escape(node.id) + '">' +
          symbol(node.type) + escape(kind[node.type]) + '</button>';
        return '<tr' + (node.id === selectedId ? ' class="simple-selected"' : '') + '><td>' +
          nameField(node, 'name', 'Branch name for ' + node.name) + '</td>' +
          (chance ? '<td>' + probabilityCell(node, status, project) + '</td>' : '') +
          (anyOutcome ? '<td>' + (terminal ? numberField(node, 'cost', 'Cost for ' + node.name, project) : '—') +
            '</td><td>' + (terminal ? outcomeCell(node, project, unit) : '—') + '</td>' : '') +
          '<td>' + next + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function selectedInputs(options) {
    const {project, node, parent, status, hybrid, symbol} = options;
    const group = node.type === 'chance' || node.type === 'decision';
    const chance = node.type === 'chance';
    const heading = group ? '<label class="pw-field simple-title">' + kind[node.type] + ' name' +
        nameField(node, 'name', kind[node.type] + ' name') + '</label>' :
      '<h3>' + (node.type === 'markov' ? 'Cohort inputs' : 'Outcome') + '</h3>';
    const titlePath = '<div class="pw-path" data-pw-path>' + options.path.map(escape).join(' › ') + '</div>';
    let body = '';
    if (node.type === 'markov') {
      body = '<div data-pw-cohort></div>';
    } else {
      body = branchTable(project, group ? node.children : [node], group ? node : parent, status, node.id, symbol);
      if ((group ? node : parent)?.type === 'chance') body += '<p class="pw-status" data-pw-total role="status">' +
        escape(totalLabel(status, group ? node : parent)) + '</p>';
    }
    let actions = '';
    if (group) actions += button('add-branch', chance ? 'Add branch' : 'Add option');
    if (node.type === 'terminal' && hybrid) actions += button('attach-cohort', 'Add Markov cohort');
    if (node.type === 'markov') actions += button('split-chance', 'Add chance event before cohort');
    if (node.type === 'terminal' || node.type === 'markov') {
      actions += '<details data-pw-details="more"><summary>More branch actions</summary>' +
        button('split-decision', node.type === 'markov' ? 'Add decision before cohort' : 'Add decision') +
        (parent?.children.length > 1 ? button('delete-branch', 'Remove branch') : '') + '</details>';
    } else if (parent?.children.length > 1) {
      actions += '<details data-pw-details="more"><summary>More branch actions</summary>' +
        button('delete-branch', 'Remove branch') + '</details>';
    }
    const nonzero = key => node[key] != null && String(node[key]).trim() !== '' && Number(node[key]) !== 0;
    let rewards = '';
    if (node.type !== 'terminal' && (nonzero('cost') || nonzero('effect'))) {
      rewards += '<label class="pw-field">Cost at entry (' + escape(project.settings.currency) + ')' +
        numberField(node, 'cost', 'Cost at entry', project) + '</label>' +
        '<label class="pw-field">Outcome at entry (' + escape(global.ModelEngine.outcomeLabel(project)) + ')' +
        numberField(node, 'effect', 'Outcome at entry', project) + '</label>';
    }
    if (nonzero('time')) rewards += '<label class="pw-field">Payoff year' +
      numberField(node, 'time', 'Payoff year', project) + '</label>';
    return titlePath + heading + body + (rewards ? '<div class="pw-fields">' + rewards + '</div>' : '') +
      '<div class="simple-actions">' + actions + '</div>';
  }

  global.SimpleTree = {strategyControls, selectedInputs, totalLabel, percent};
})(typeof window === 'undefined' ? globalThis : window);
