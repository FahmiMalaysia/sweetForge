/**
 * tutorials/tree.ts — helper pure untuk baca pokok objek (tiada React).
 */
import type { TutorialObject } from "./types";

export function flatten(objs: TutorialObject[]): TutorialObject[] {
  const out: TutorialObject[] = [];
  const visit = (list: TutorialObject[]) => {
    for (const o of list) {
      out.push(o);
      if (o.children?.length) visit(o.children);
    }
  };
  visit(objs);
  return out;
}

export function findById(objs: TutorialObject[], id?: string): TutorialObject | undefined {
  if (!id) return undefined;
  return flatten(objs).find((o) => o.id === id);
}

export function rootIds(objs: TutorialObject[]): string[] {
  return objs.map((o) => o.id);
}

export function hasComponent(obj: TutorialObject | undefined, type: string): boolean {
  return !!obj?.components?.some((c) => c.type === type);
}
