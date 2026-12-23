/*
 * The example picker's order: one group per ENCS4110 lab ("experiment" in
 * example.json), the lab's own examples first in the lab's order
 * ("labExample"), then the simulator's extra examples by name; then the
 * course's Extra Experiments in its order ("extraExperiment"); last, the
 * optional projects ("project": true), which belong to no lab, by name.
 */

/** Each lab's topic, as the course names its experiment page. */
export const LAB_TOPICS = Object.freeze({
  5: "GPIO output",
  6: "GPIO inputs and interrupts",
  7: "Timers",
  8: "Character LCD",
  9: "ADC",
  10: "UART",
});

/** The label of the picker's group of the course's Extra Experiments. */
export const EXTRAS_LABEL = "Extra experiments";

/** The label of the picker's group of optional projects. */
export const PROJECTS_LABEL = "Optional projects";

/** The picker's groups, in lab order, then the extra experiments and the optional projects: [{ label, examples }]. */
export function groupByLab(examples) {
  const projects = examples.filter((example) => example.project === true);
  const extras = examples.filter((example) => example.extraExperiment !== undefined);
  const others = examples.filter((example) => example.project !== true && example.extraExperiment === undefined);
  const labs = [...new Set(others.map((example) => example.experiment ?? null))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  const groups = labs.map((lab) => ({
    label: lab === null ? "Other examples" : LAB_TOPICS[lab] ? `Lab ${lab} · ${LAB_TOPICS[lab]}` : `Lab ${lab}`,
    examples: others.filter((example) => (example.experiment ?? null) === lab).sort(inLabOrder),
  }));
  if (extras.length) {
    groups.push({ label: EXTRAS_LABEL, examples: [...extras].sort((a, b) => a.extraExperiment - b.extraExperiment || a.title.localeCompare(b.title)) });
  }
  if (projects.length) {
    groups.push({ label: PROJECTS_LABEL, examples: [...projects].sort((a, b) => a.title.localeCompare(b.title)) });
  }
  return groups;
}

function inLabOrder(a, b) {
  const byLab = (a.labExample ?? Infinity) - (b.labExample ?? Infinity);
  return Number.isNaN(byLab) || byLab === 0 ? a.title.localeCompare(b.title) : byLab;
}

/** The example a workspace starts from: the restored draft's, else the one marked "default", else the first. */
export function startingExample(examples, draftExampleId) {
  return examples.find((example) => example.id === draftExampleId) ?? examples.find((example) => example.default) ?? examples[0];
}
