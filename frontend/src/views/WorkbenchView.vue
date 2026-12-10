<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出{{ meta.name }}清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <form class="lookup-bar" data-testid="reg-lookup-form" @submit.prevent="openByLookup">
      <label class="lookup-item">
        <span>按登记编号打开历史记录</span>
        <input
          v-model="lookupValue"
          data-testid="reg-lookup-input"
          placeholder="例如 R-18 / R-20"
          aria-label="登记编号"
        />
      </label>
      <button class="btn primary" data-testid="reg-lookup-button" type="submit">按编号打开</button>
      <span class="lookup-hint">已知登记编号可直接定位实际已办记录；路径变更 R-18 可从记录进入对应旧版图册并保留编号身份回查。</span>
    </form>

    <div v-if="lookupMiss" class="lookup-miss" data-testid="lookup-miss" role="alert">
      未找到登记编号「{{ lookupMiss }}」的{{ meta.entity }}记录，请核对编号后重试（不会滑到其他登记）。
    </div>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="String(row.id)"
          :data-testid="`row-${row.id}`"
          :data-status="String(row.status)"
          :data-reg="String(row['登记编号'] ?? '')"
          :class="{ 'row-selected': selectedReg && String(row['登记编号']) === selectedReg }"
        >
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              class="link"
              type="button"
              :data-testid="`open-record-${row.id}`"
              @click="openRow(row)"
            >
              查看记录
            </button>
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              :disabled="actionBusy === `${Number(row.id)}:${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">
            暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
          </td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <div v-if="selected" class="modal-backdrop" data-testid="record-detail" :data-reg="String(selected['登记编号'] ?? '')">
      <div class="modal record-modal" role="dialog" aria-modal="true" :aria-label="`${meta.entity}记录 ${selected['登记编号']}`">
        <header class="detail-head">
          <div>
            <h3>{{ meta.entity }}记录 · <span data-testid="detail-reg">{{ selected['登记编号'] }}</span></h3>
            <p class="detail-status-line">
              当前状态：<strong :data-testid="`detail-status`">{{ selected.status }}</strong>
              <span class="detail-flags">{{ selected.pending ? '（待处理）' : '（已落定）' }}{{ selected.abnormal ? ' · 异常' : '' }}</span>
            </p>
          </div>
          <button class="btn ghost" data-testid="detail-close" type="button" @click="closeDetail">关闭</button>
        </header>

        <dl class="detail-grid">
          <template v-for="field in detailFields" :key="field">
            <dt>{{ field }}</dt>
            <dd :data-testid="`detail-field-${field}`">{{ selected[field] === '' || selected[field] === undefined || selected[field] === null ? '—' : selected[field] }}</dd>
          </template>
        </dl>

        <div class="detail-actions">
          <button
            v-for="action in meta.actions"
            :key="action"
            class="btn"
            type="button"
            :data-testid="`detail-action-${action}`"
            :disabled="actionBusy === `${Number(selected.id)}:${action}`"
            @click="runAction(action, selected)"
          >
            {{ action }}{{ actionBusy === `${Number(selected.id)}:${action}` ? '…' : '' }}
          </button>
          <a
            v-if="hasAtlasEntry(selected)"
            class="btn primary atlas-link"
            data-testid="open-atlas"
            :href="atlasHref(selected)"
          >
            从该记录进入旧图册（{{ atlasVersion(selected) }}）
          </a>
          <span v-else-if="meta.key === 'route' && String(selected['登记编号']) === 'R-20'" class="muted-note" data-testid="r20-pending-note">
            R-20 仍在待确认，尚未发布图册入口；重复提交按登记编号幂等处理。
          </span>
        </div>

        <p v-if="noticeMessage" class="notice-text" data-testid="detail-notice">{{ noticeMessage }}</p>
        <p v-if="errorMessage" class="error-text" data-testid="detail-error">{{ errorMessage }}</p>
      </div>
    </div>

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录</span>
      <span v-if="noticeMessage" class="notice-text" data-testid="page-notice">{{ noticeMessage }}</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ moduleKey: string; regNo?: string }>()
const meta = moduleMeta(props.moduleKey)
const route = useRoute()
const router = useRouter()

const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const noticeMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})

// 按登记编号打开 / 深链 ?reg=R-18 的记录身份保留。
const lookupValue = ref('')
const selectedReg = ref('')
const selected = ref<EntryRow | null>(null)
const lookupMiss = ref('')
const actionBusy = ref('')

// 详情里除标准字段外，还展示种子记录携带的扩展事实（如图册版本、确认日期）。
const detailFields = computed(() => {
  const extra = ['图册版本', '关联路线', '确认日期']
  return [...meta.fields, ...extra.filter((field) => selected.value && field in selected.value)]
})

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === (meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1])).length,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  noticeMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  if (creating.value) return
  creating.value = true
  errorMessage.value = ''
  noticeMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    noticeMessage.value = result.message
    await reload()
    // 若提交带登记编号且命中（含幂等命中已有记录），直接打开该记录，便于核对身份。
    const reg = String(createValues.value['登记编号'] ?? '').trim()
    if (reg) applyReg(reg)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  const lockKey = `${Number(row.id)}:${action}`
  if (actionBusy.value) return
  actionBusy.value = lockKey
  errorMessage.value = ''
  noticeMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    noticeMessage.value = result.message
    await reload()
    if (selectedReg.value) applyReg(selectedReg.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  } finally {
    actionBusy.value = ''
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    if (selectedReg.value) applyReg(selectedReg.value)
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

function findRowByReg(reg: string): EntryRow | undefined {
  const key = reg.trim()
  return rows.value.find((row) => String(row['登记编号'] ?? '').trim() === key)
}

// 以登记编号为唯一身份打开记录；找不到时明确提示，绝不回退到第一条或滑到别的编号。
function applyReg(reg: string) {
  const key = reg.trim()
  if (!key) return
  lookupValue.value = key
  selectedReg.value = key
  const row = findRowByReg(key)
  if (row) {
    selected.value = row
    lookupMiss.value = ''
  } else {
    selected.value = null
    lookupMiss.value = key
  }
}

function openByLookup() {
  const key = lookupValue.value.trim()
  if (!key) return
  router.push({ name: 'module', params: { moduleKey: props.moduleKey }, query: { reg: key } })
  applyReg(key)
}

function openRow(row: EntryRow) {
  const reg = String(row['登记编号'] ?? '').trim()
  if (!reg) return
  router.push({ name: 'module', params: { moduleKey: props.moduleKey }, query: { reg } })
  applyReg(reg)
}

function closeDetail() {
  selected.value = null
  selectedReg.value = ''
  lookupMiss.value = ''
  lookupValue.value = ''
  if (route.query.reg || route.query.id) {
    router.replace({ name: 'module', params: { moduleKey: props.moduleKey } })
  }
}

function atlasVersion(row: EntryRow): string {
  return String(row['图册版本'] ?? '').trim() || 'v1'
}

function hasAtlasEntry(row: EntryRow): boolean {
  if (meta.key !== 'route') return false
  if (String(row['图册版本'] ?? '').trim()) return true
  return String(row['登记编号'] ?? '').trim() === 'R-18'
}

// R-18 记录进入的是与其确认事实绑定的旧版入口（显式钉版 v1），
// 查询串保留 reg 身份，图册页可沿该身份回查 R-18。
function atlasHref(row: EntryRow): string {
  const reg = String(row['登记编号'] ?? '').trim()
  const version = atlasVersion(row)
  const query = new URLSearchParams({ reg })
  if (version) query.set('release', version)
  return `/desk.html?${query.toString()}`
}

// 浏览器前进/后退或外部深链改变 ?reg= 时同步详情。
watch(
  () => [route.query.reg, route.query.id] as const,
  ([regRaw, idRaw]) => {
    const reg = String(regRaw ?? idRaw ?? '').trim()
    if (reg) applyReg(reg)
    else if (selected.value) closeDetail()
  },
)

onMounted(async () => {
  await reload()
  const initial = String(route.query.reg ?? route.query.id ?? props.regNo ?? '').trim()
  if (initial) applyReg(initial)
})
</script>

<style scoped>
.lookup-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  margin: 0 0 12px;
}
.lookup-item { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.lookup-item input { min-width: 220px; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; font: inherit; }
.lookup-hint { font-size: 12px; color: var(--muted); max-width: 460px; line-height: 1.5; }
.lookup-miss {
  background: #fef3f2;
  border: 1px solid #fecdca;
  color: #b42318;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  margin-bottom: 12px;
}
.data-table tr.row-selected td { background: #eef6e9; }
.record-modal { width: min(680px, 100%); }
.detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.detail-head h3 { margin: 0 0 6px; font-size: 18px; }
.detail-status-line { margin: 0; font-size: 13px; color: var(--muted); }
.detail-flags { margin-left: 6px; }
.detail-grid {
  display: grid;
  grid-template-columns: 130px 1fr;
  gap: 0;
  margin: 14px 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.detail-grid dt,
.detail-grid dd { margin: 0; padding: 9px 12px; font-size: 13px; border-bottom: 1px solid var(--border); }
.detail-grid dt { background: #e6ede7; color: #344e40; font-weight: 600; }
.detail-grid dd { background: #fff; word-break: break-word; }
.detail-grid dt:nth-last-child(2),
.detail-grid dd:last-child { border-bottom: 0; }
.detail-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.atlas-link { text-decoration: none; display: inline-flex; align-items: center; }
.muted-note { font-size: 12px; color: var(--muted); }
.notice-text { color: #175849; font-size: 12px; }
</style>
