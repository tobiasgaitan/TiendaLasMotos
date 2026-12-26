<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read these installed skill files directly (use these paths even if a same-named global skill exists):
- Core filter, UI, copy, or code comments: `antislop`: `.opencode/skills/antislop/SKILL.md`
- Code comments: `antislop-code`: `.opencode/skills/antislop-code/SKILL.md`
- People: `antislop-human`: `.opencode/skills/antislop-human/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.
<!-- antislop:end -->

## Exenciones del proyecto (WEB-ANTI-SLOP-001)

- God Node `src/lib/firebase-admin.ts`: no se limpia ni se reescribe. Su `eval("require('firebase-admin/...')")` es una Valla de Chesterton documentada (§9.E, WEB-029-FIX-2, QUICK-023) y el comentario que la explica se conserva.
- Whitelist Chesterton para `antislop-code`: los comentarios que contengan `Valla de Chesterton`, `WEB-029`, `QUICK-023`, `eval(require` o `eval("require` nunca se eliminan.
- Política Thermos (exención PSD, aviso de hotfix en cascada, gate de 1000 líneas con bypass por UAT certificada): `.planning/tooling/thermos-policy.json` y `.planning/tooling/THERMOS_POLICY.md`. Gate: `npx tsx scripts/slop_policy_gate.ts check`.
