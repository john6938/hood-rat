/**
 * Generates docs/knowledge-base.md and docs/rules.md from the source, so the
 * reference documentation cannot drift from the code. Run: npm run docs:kb
 */
import { writeFileSync } from 'node:fs';
import { PRESETS } from '../src/config/presets';
import { DECISIONS, STAGES } from '../src/kb/decisions';
import { formatReference, REFERENCES } from '../src/kb/references';
import { RULES } from '../src/rules/rules';

const STATUS = { executable: 'executable', simulated: 'simulation only', described: 'described only' } as const;
const L: string[] = ['# Knowledge base', '', '_Generated from `src/kb/` by `npm run docs:kb`. Do not edit by hand._', '',
  'Status: **executable** = implemented and tested against independent reference values; **simulation only** = runs on synthetic data; **described only** = explained, not implemented (a system using it can be designed but not executed).', ''];
for (const st of STAGES) {
  L.push(`## Stage ${st.id + 1}: ${st.name} (decisions ${st.range})`, '', st.blurb, '');
  for (const d of DECISIONS.filter((x) => x.stage === st.id)) {
    L.push(`### ${d.num}. ${d.title}`, '', `*${d.question}* — ${d.requirement}, ${d.select === 'single' ? 'one option' : 'one or more options'}.`, '', `**Lay.** ${d.explain.lay}`, '', `**Technical.** ${d.explain.technical.join(' ')}`, '',
      '| Option | Status | Summary |', '|---|---|---|', ...d.options.map((o) => `| ${o.name} | ${STATUS[o.status]} | ${o.short.replace(/\|/g, '\\|')} |`), '');
    if (d.params?.length) L.push('Parameters: ' + d.params.map((p) => `\`${p.id}\` (${p.label}, default ${String(p.default)})`).join('; ') + '.', '');
  }
}
L.push('## Presets', '', '| Preset | Kind | Summary |', '|---|---|---|', ...PRESETS.map((p) => `| ${p.name} | ${p.kind} | ${p.summary} |`), '');
for (const p of PRESETS.filter((x) => x.deviations?.length)) L.push(`**${p.name}** — simplifications: ${p.deviations!.join(' ')}`, '');
L.push('## References', '', 'APA 7th edition. All entries are marked unchecked until verified against the original publication.', '', ...Object.values(REFERENCES).sort((a, b) => a.authors[0][0].localeCompare(b.authors[0][0], 'en') || String(a.year).localeCompare(String(b.year))).map((r) => `- ${formatReference(r, 'markdown')} (key \`${r.key}\`)`), '');
writeFileSync('docs/knowledge-base.md', L.join('\n'));

const R = ['# Compatibility rules', '', '_Generated from `src/rules/rules.ts` by `npm run docs:kb`._', '',
  'Severity: **hard** = invalid, blocks execution; **soft** = questionable, needs justification; **info** = guidance. Rules check compatibility, not validity: only empirical validation shows whether a system works.', '',
  '| Rule | Description |', '|---|---|', ...RULES.map((r) => `| \`${r.id}\` | ${r.description.replace(/\|/g, '\\|')} |`), ''];
writeFileSync('docs/rules.md', R.join('\n'));
console.log(`wrote docs/knowledge-base.md (${DECISIONS.length} decisions) and docs/rules.md (${RULES.length} rules)`);
