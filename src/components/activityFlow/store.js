import { computed, nextTick, reactive, watch } from "vue";
import { cloneGroup, cloneGroups, cloneItem, cloneLinks, normalizeValueEntries } from "./utils";

let tempSeed = 0;

const createTempId = (groupId) => {
  tempSeed += 1;
  return `${groupId}__af_${tempSeed}`;
};

const resolveInsertIndex = (index, length) => {
  if (!Number.isFinite(index)) return length;
  return Math.min(Math.max(index, 0), length);
};

/**
 * 数据层：结构数据与数值更新共用一份响应式模型。
 * 值级 / 项级更新只改条目对象，不触发布局计算；结构变更才重排。
 * 受控模式下按微任务合并 emit，并使用 copy-on-write 只克隆被改动的分组与条目。
 */
export const createActivityStore = ({ props, emit }) => {
  const model = reactive({
    groups: cloneGroups(props.groups),
    links: cloneLinks(props.links),
  });
  const workingGroups = computed(() => (props.mutable ? props.groups : model.groups));
  const workingLinks = computed(() => (props.mutable ? props.links : model.links));

  const dirty = { groups: new Set(), items: new WeakSet(), links: false, full: false };
  const itemIndex = new Map();
  let indexDirty = true;
  let emitScheduled = false;
  let emittedGroups = null;
  let emittedLinks = null;

  const resetDirty = () => {
    dirty.groups.clear();
    dirty.items = new WeakSet();
    dirty.links = false;
    dirty.full = false;
  };

  const markGroup = (group) => {
    if (props.mutable || !group) return;
    if (group.id === undefined || group.id === null) dirty.full = true;
    else dirty.groups.add(group.id);
  };

  const markItem = (group, item) => {
    if (props.mutable) return;
    markGroup(group);
    dirty.items.add(item);
  };

  const invalidateIndex = () => {
    indexDirty = true;
  };

  const scheduleEmit = () => {
    if (props.mutable || emitScheduled) return;
    emitScheduled = true;
    Promise.resolve().then(() => {
      if (emitScheduled) emitChanges();
    });
  };

  const ensureIndex = () => {
    if (!indexDirty) return itemIndex;
    itemIndex.clear();
    workingGroups.value.forEach((group) => {
      (group.items || []).forEach((item) => {
        if (item.id === undefined || item.id === null) return;
        itemIndex.set(String(item.id), { group, item });
      });
    });
    indexDirty = false;
    return itemIndex;
  };

  const findGroup = (groupId) =>
    workingGroups.value.find((group) => group.id === groupId) || null;

  const resolveTarget = (key) => {
    if (key === null || key === undefined) return null;
    if (Array.isArray(key)) {
      const [groupId, index] = key;
      const group = findGroup(groupId);
      const item = group?.items?.[index];
      return item ? { group, item } : null;
    }
    if (typeof key === "object") {
      const group = findGroup(key.groupId);
      if (!group) return null;
      const item = key.itemId !== undefined
        ? (group.items || []).find((entry) => entry.id === key.itemId)
        : group.items?.[key.index];
      return item ? { group, item } : null;
    }
    return ensureIndex().get(String(key)) || null;
  };

  const buildGroupsPayload = () => workingGroups.value.map((group) => {
    if (dirty.full) return cloneGroup(group);
    if (!dirty.groups.has(group.id)) return group;
    return {
      ...group,
      items: (group.items || []).map((item) => (dirty.items.has(item) ? { ...item } : item)),
    };
  });

  const buildLinksPayload = () => workingLinks.value.map((link) => ({ ...link }));

  const emitChanges = () => {
    emitScheduled = false;
    if (props.mutable) {
      resetDirty();
      return;
    }
    const hasGroupChange = dirty.full || dirty.groups.size > 0;
    const groupsPayload = hasGroupChange ? buildGroupsPayload() : null;
    const linksPayload = dirty.links || dirty.full ? buildLinksPayload() : null;
    resetDirty();
    if (groupsPayload) {
      emittedGroups = groupsPayload;
      emit("update:groups", groupsPayload);
    }
    if (linksPayload) {
      emittedLinks = linksPayload;
      emit("update:links", linksPayload);
    }
    if (groupsPayload || linksPayload) {
      emit("change", {
        groups: groupsPayload || workingGroups.value,
        links: linksPayload || workingLinks.value,
      });
    }
  };

  const flush = async () => {
    if (emitScheduled) emitChanges();
    await nextTick();
  };

  const setItemValue = (key, value) => {
    const target = resolveTarget(key);
    if (!target) return false;
    target.item.value = value;
    markItem(target.group, target.item);
    scheduleEmit();
    return true;
  };

  const setItemValues = (entries) => {
    normalizeValueEntries(entries).forEach(([key, value]) => {
      const target = resolveTarget(key);
      if (!target) return;
      target.item.value = value;
      markItem(target.group, target.item);
    });
    scheduleEmit();
  };

  const setGroupValues = (groupId, value) => {
    const group = findGroup(groupId);
    if (!group) return 0;
    (group.items || []).forEach((item) => {
      item.value = value;
      markItem(group, item);
    });
    scheduleEmit();
    return (group.items || []).length;
  };

  const updateItemsWhere = (groupId, predicate, patch) => {
    const group = findGroup(groupId);
    if (!group || typeof predicate !== "function") return 0;
    let count = 0;
    (group.items || []).forEach((item, index) => {
      if (!predicate(item, index, group)) return;
      Object.assign(item, patch);
      markItem(group, item);
      count += 1;
    });
    scheduleEmit();
    return count;
  };

  const patchItem = (key, patch) => {
    const target = resolveTarget(key);
    if (!target || !patch) return false;
    Object.assign(target.item, patch);
    markItem(target.group, target.item);
    scheduleEmit();
    return true;
  };

  const patchItems = (patches) => {
    (Array.isArray(patches) ? patches : []).forEach((entry) => {
      if (!entry || !entry.patch) return;
      const target = resolveTarget(entry.key);
      if (!target) return;
      Object.assign(target.item, entry.patch);
      markItem(target.group, target.item);
    });
    scheduleEmit();
  };

  const addItems = (groupId, items = [], index) => {
    const group = findGroup(groupId);
    if (!group) return [];
    if (!Array.isArray(group.items)) group.items = [];
    const insertIndex = resolveInsertIndex(index, group.items.length);
    const created = (Array.isArray(items) ? items : [items])
      .filter(Boolean)
      .map((item) => cloneItem({ id: item.id ?? createTempId(group.id), ...item }));
    group.items.splice(insertIndex, 0, ...created);
    markGroup(group);
    invalidateIndex();
    scheduleEmit();
    return created.map((item) => item.id);
  };

  const removeItems = (keys) => {
    const targets = (Array.isArray(keys) ? keys : [keys])
      .map(resolveTarget)
      .filter(Boolean);
    let count = 0;
    targets.forEach(({ group, item }) => {
      const list = group.items || [];
      const index = list.indexOf(item);
      if (index < 0) return;
      list.splice(index, 1);
      markGroup(group);
      count += 1;
    });
    invalidateIndex();
    scheduleEmit();
    return count;
  };

  const moveItem = (key, targetIndex) => {
    const target = resolveTarget(key);
    if (!target || !Number.isFinite(targetIndex)) return false;
    const list = target.group.items || [];
    const currentIndex = list.indexOf(target.item);
    if (currentIndex < 0) return false;
    const nextIndex = resolveInsertIndex(targetIndex, list.length - 1);
    list.splice(currentIndex, 1);
    list.splice(nextIndex, 0, target.item);
    markGroup(target.group);
    invalidateIndex();
    scheduleEmit();
    return true;
  };

  const updateGroup = (groupId, patch) => {
    const group = findGroup(groupId);
    if (!group || !patch) return false;
    Object.assign(group, patch);
    markGroup(group);
    scheduleEmit();
    return true;
  };

  const addGroups = (groups) => {
    const list = Array.isArray(groups) ? groups : [groups];
    const created = list.filter(Boolean).map((group) => cloneGroup({ items: [], ...group }));
    workingGroups.value.push(...created);
    if (!props.mutable) dirty.full = true;
    invalidateIndex();
    scheduleEmit();
    return created;
  };

  const removeGroups = (ids) => {
    const list = workingGroups.value;
    const keys = Array.isArray(ids) ? ids : [ids];
    keys.forEach((id) => {
      const index = list.findIndex((group) => group.id === id);
      if (index >= 0) list.splice(index, 1);
    });
    if (!props.mutable) dirty.full = true;
    invalidateIndex();
    scheduleEmit();
  };

  const updateLinks = (links) => {
    const list = workingLinks.value;
    list.splice(0, list.length, ...cloneLinks(Array.isArray(links) ? links : []));
    if (!props.mutable) dirty.links = true;
    scheduleEmit();
  };

  const getItem = (key) => resolveTarget(key)?.item ?? null;
  const getGroups = () => workingGroups.value;
  const getLinks = () => workingLinks.value;

  const batch = (fn) => {
    if (typeof fn === "function") fn(api);
    scheduleEmit();
    return flush();
  };

  watch(
    () => props.groups,
    (value) => {
      if (props.mutable || value === emittedGroups) return;
      model.groups = cloneGroups(value);
      emittedGroups = null;
      invalidateIndex();
    },
  );

  watch(
    () => props.links,
    (value) => {
      if (props.mutable || value === emittedLinks) return;
      model.links = cloneLinks(value);
      emittedLinks = null;
    },
  );

  const api = {
    setItemValue,
    setItemValues,
    setGroupValues,
    updateItemsWhere,
    patchItem,
    patchItems,
    addItems,
    removeItems,
    moveItem,
    updateGroup,
    addGroups,
    removeGroups,
    updateLinks,
    getItem,
    getGroups,
    getLinks,
    batch,
    flush,
  };

  return { model, workingGroups, workingLinks, api };
};
