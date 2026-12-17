# SweetForge Beginner Visual Script Plan

## Goal
Visual Script is a beginner-first Scratch-style structured editor, not manual Python displayed inside boxes. Code and Visual remain two synchronized views of the same executable SweetForge/Python-like source.

## Block language
- Event hat blocks: When Game Starts, Every Frame, touch, collision, key, scene, and other runtime events.
- Stack/action blocks: movement, object, animation, input, camera, text, audio, physics, storage, math, debug, and every registered SweetForge function.
- C-shaped control blocks: if/elif/else, for, while, and function definitions, with nested child stacks.
- Variable blocks: friendly scope selector (Global, Local, Object Property), variable name, operation, and value.
- Condition blocks: operand slots, comparison operators, AND/OR connectors, parentheses, and boolean values.
- Value/boolean pills inside blocks.
- Advanced Python fallback blocks for valid syntax that has no dedicated beginner block.
- Red repair blocks for invalid/incomplete code; source text is never discarded.

## Required condition coverage
The visual condition renderer must preserve and visibly represent compound conditions including:
- `if kanan or kiri == True:`
- `if (kanan || kiri) == True:`
- `if g.po and g.jp == True:`
- equivalent forms using `and`, `or`, `&&`, `||`, comparisons, booleans, globals, locals, properties, and parentheses.

## Synchronization
- Visual edits generate the same Python-like code executed by Code mode.
- Valid manual code is parsed back into event/control/action/value blocks.
- A visual-generated source snapshot is retained.
- Manual changes compared with that snapshot receive an `Edited in Code` badge on the affected block.
- Editing that block in Visual updates the snapshot and clears the badge.
- Unknown valid syntax becomes an Advanced Python block.
- Invalid syntax remains visible as a red repair block.

## Interaction
- New scripts start empty.
- Add Block opens a searchable, categorized syntax palette.
- Blocks support tap-to-add and drag/drop.
- Drop zones exist before, between, inside, and after blocks, allowing insertion in the middle of a script.
- Event/control blocks accept nested blocks.
- The workspace scrolls vertically only.
- Line numbers remain available as a bridge to Code mode.
