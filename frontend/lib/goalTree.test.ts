import { describe, expect, it } from "vitest";

import { buildGoalTree, countDescendants, FlatGoalNode, parseBulkText, toItemsPayload } from "./goalTree";

function node(id: number, parentId: number | null, isGroup: boolean, title = `Узел ${id}`): FlatGoalNode {
  return { id, title, parent_id: parentId, is_group: isGroup, position: id, is_completed: false, completed_at: null, created_at: "", updated_at: "" };
}

describe("buildGoalTree", () => {
  it("строит дерево произвольной глубины и сохраняет порядок", () => {
    const flat = [node(1, null, true), node(2, 1, true), node(3, 2, false), node(4, 2, false), node(5, null, false)];
    const tree = buildGoalTree(flat);
    expect(tree.map((item) => item.id)).toEqual([1, 5]);
    expect(tree[0].children[0].children.map((item) => item.id)).toEqual([3, 4]);
  });
});

describe("countDescendants", () => {
  it("считает задания и подгруппы всех уровней", () => {
    const flat = [node(1, null, true), node(2, 1, true), node(3, 2, false), node(4, 2, false), node(5, 1, false)];
    expect(countDescendants(flat, 1)).toEqual({ groups: 1, leaves: 3 });
    expect(countDescendants(flat, 2)).toEqual({ groups: 0, leaves: 2 });
  });
});

describe("parseBulkText", () => {
  it("плоский список", () => {
    const result = parseBulkText("Задание 1\nЗадание 2\n\nЗадание 3");
    expect(result.errors).toEqual([]);
    expect(result.count).toBe(3);
    expect(result.items.map((item) => item.title)).toEqual(["Задание 1", "Задание 2", "Задание 3"]);
  });

  it("отступы пробелами и табами создают вложенность", () => {
    const result = parseBulkText("Модуль 1\n  Урок 9\n    Задание 1\n\t\tЗадание 2\n  Урок 10");
    expect(result.errors).toEqual([]);
    expect(result.count).toBe(5);
    const moduleItem = result.items[0];
    expect(moduleItem.children?.map((item) => item.title)).toEqual(["Урок 9", "Урок 10"]);
    expect(moduleItem.children?.[0].children?.map((item) => item.title)).toEqual(["Задание 1", "Задание 2"]);
  });

  it("прижимает скачок отступа к предыдущему уровню + 1", () => {
    const result = parseBulkText("Корень\n        Слишком глубоко сразу");
    expect(result.items[0].children?.[0].title).toBe("Слишком глубоко сразу");
  });

  it("ограничивает количество и глубину", () => {
    const many = Array.from({ length: 501 }, (_, index) => `Задание ${index}`).join("\n");
    expect(parseBulkText(many).errors.join()).toContain("максимум 500");
    let deep = "";
    for (let index = 0; index < 22; index += 1) deep += `${"  ".repeat(index)}Уровень\n`;
    expect(parseBulkText(deep).errors.join()).toContain("максимум 20");
  });

  it("отмечает слишком длинные названия", () => {
    expect(parseBulkText("а".repeat(201)).errors.join()).toContain("200 символов");
  });
});

describe("toItemsPayload", () => {
  it("листья без ключа children, группы с children", () => {
    const payload = toItemsPayload([{ title: "Модуль", children: [{ title: "Задание" }] }]);
    expect(payload).toEqual([{ title: "Модуль", children: [{ title: "Задание" }] }]);
    expect("children" in payload[0].children![0]).toBe(false);
  });
});
