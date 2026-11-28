const crypto = require('node:crypto');

const STUDENT_IDS = Array.from({ length: 40 }, (_, index) => index + 1);
const GROUP_IDS = Array.from({ length: 8 }, (_, index) => index + 1);

function validateStudents(data) {
  if (!data || !Array.isArray(data.students)) return '学生名单格式无效';
  if (data.students.length !== 40) return `学生人数必须为 40，当前为 ${data.students.length}`;
  for (let index = 0; index < 40; index += 1) {
    const student = data.students[index];
    if (!student || student.id !== index + 1) return `学号不连续：第 ${index + 1} 位应为学号 ${index + 1}`;
    if (!String(student.name || '').trim()) return `学号 ${index + 1} 缺少姓名`;
  }
  const names = data.students.map((item) => item.name.trim());
  if (new Set(names).size !== names.length) return '学生姓名存在重复，请核对名单';
  return '';
}

function normalizePool(pool) {
  const values = Array.isArray(pool) ? pool : STUDENT_IDS;
  return STUDENT_IDS.filter((id) => values.includes(id));
}

function createDefaultProfile() {
  return {
    version: 1,
    binding: null,
    storage: 'local',
    location: '',
    pool: [...STUDENT_IDS],
    drawn: [],
    settings: { excludeDrawn: true, allowRepeat: false },
    history: [],
  };
}

function normalizeProfile(raw) {
  const defaults = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return defaults;
  const history = Array.isArray(raw.history) ? raw.history.filter((entry) => entry && (entry.kind === 'students' || entry.kind === 'groups')).slice(0, 100).map((entry) => ({
    id: String(entry.id || crypto.randomUUID()),
    at: String(entry.at || new Date().toISOString()),
    kind: entry.kind,
    students: Array.isArray(entry.students) ? entry.students.filter((student) => student && Number.isInteger(student.id) && typeof student.name === 'string') : [],
    groups: Array.isArray(entry.groups) ? entry.groups.filter((group) => Number.isInteger(group) && group >= 1 && group <= 8) : [],
  })) : [];
  return {
    ...defaults,
    binding: raw.binding && raw.binding.volumeLabel && raw.binding.serialNumber ? {
      volumeLabel: String(raw.binding.volumeLabel),
      serialNumber: String(raw.binding.serialNumber),
    } : null,
    storage: raw.storage === 'usb' ? 'usb' : 'local',
    location: String(raw.location || ''),
    pool: normalizePool(raw.pool),
    drawn: Array.isArray(raw.drawn) ? raw.drawn.filter((id) => STUDENT_IDS.includes(id)) : [],
    settings: {
      excludeDrawn: raw.settings?.excludeDrawn !== false,
      allowRepeat: raw.settings?.allowRepeat === true,
    },
    history,
  };
}

function randomIndex(length, rng = Math.random) {
  return Math.floor(rng() * length);
}

function sampleUnique(values, count, rng = Math.random) {
  const pool = [...values];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const target = randomIndex(index + 1, rng);
    [pool[index], pool[target]] = [pool[target], pool[index]];
  }
  return pool.slice(0, Math.max(0, count));
}

function sampleWithReplacement(values, count, rng = Math.random) {
  return Array.from({ length: Math.max(0, count) }, () => values[randomIndex(values.length, rng)]);
}

function drawStudents(profile, allStudents, count, filter = 'all', rng = Math.random) {
  const current = normalizeProfile(profile);
  const studentMap = new Map(allStudents.map((student) => [student.id, student]));
  let eligible = current.pool.filter((id) => {
    const student = studentMap.get(id);
    if (!student) return false;
    if (filter === 'male' || filter === 'female') return student.gender === filter;
    return true;
  });
  if (current.settings.excludeDrawn && !current.settings.allowRepeat) {
    eligible = eligible.filter((id) => !current.drawn.includes(id));
  }
  if (!eligible.length) {
    return { error: filter === 'all' ? '参与抽签的人选已全部抽完，可一键重置已抽记录' : '当前性别暂无可抽取人选，请先补充性别或换用全部人选' };
  }
  const requested = Math.max(1, Math.min(40, Math.trunc(Number(count)) || 1));
  const selectedIds = current.settings.allowRepeat
    ? sampleWithReplacement(eligible, requested, rng)
    : sampleUnique(eligible, Math.min(requested, eligible.length), rng);
  const selected = selectedIds.map((id) => studentMap.get(id)).filter(Boolean).map((student) => ({ ...student }));
  const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind: 'students', students: selected, groups: [] };
  const next = { ...current, history: [entry, ...current.history].slice(0, 100) };
  if (current.settings.excludeDrawn && !current.settings.allowRepeat) {
    next.drawn = [...new Set([...current.drawn, ...selectedIds])];
  }
  return { profile: next, result: entry };
}

function drawGroups(profile, count, rng = Math.random) {
  const current = normalizeProfile(profile);
  const requested = Math.max(1, Math.min(8, Math.trunc(Number(count)) || 1));
  const groups = sampleUnique(GROUP_IDS, requested, rng);
  const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind: 'groups', students: [], groups };
  return { profile: { ...current, history: [entry, ...current.history].slice(0, 100) }, result: entry };
}

function updatePool(profile, pool) {
  const current = normalizeProfile(profile);
  return { ...current, pool: normalizePool(pool) };
}

function updateSettings(profile, settings) {
  const current = normalizeProfile(profile);
  return {
    ...current,
    settings: {
      excludeDrawn: settings?.excludeDrawn !== false,
      allowRepeat: settings?.allowRepeat === true,
    },
  };
}

module.exports = {
  STUDENT_IDS,
  GROUP_IDS,
  validateStudents,
  createDefaultProfile,
  normalizeProfile,
  drawStudents,
  drawGroups,
  updatePool,
  updateSettings,
  sampleUnique,
};
