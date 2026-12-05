import { emptyWorkflowArt } from './art.js';
import activity from 'lucide-static/icons/activity.svg?raw';
import arrow_right from 'lucide-static/icons/arrow-right.svg?raw';
import book_open from 'lucide-static/icons/book-open.svg?raw';
import check from 'lucide-static/icons/check.svg?raw';
import chevron_right from 'lucide-static/icons/chevron-right.svg?raw';
import factory from 'lucide-static/icons/factory.svg?raw';
import package_plus from 'lucide-static/icons/package-plus.svg?raw';
import database from 'lucide-static/icons/database.svg?raw';
import file_text from 'lucide-static/icons/file-text.svg?raw';
import git_branch from 'lucide-static/icons/git-branch.svg?raw';
import git_pull_request from 'lucide-static/icons/git-pull-request.svg?raw';
import history from 'lucide-static/icons/history.svg?raw';
import layout_dashboard from 'lucide-static/icons/layout-dashboard.svg?raw';
import network from 'lucide-static/icons/network.svg?raw';
import plus from 'lucide-static/icons/plus.svg?raw';
import radar from 'lucide-static/icons/radar.svg?raw';
import search from 'lucide-static/icons/search.svg?raw';
import shield_check from 'lucide-static/icons/shield-check.svg?raw';
import sparkles from 'lucide-static/icons/sparkles.svg?raw';
import upload from 'lucide-static/icons/upload.svg?raw';
import workflow from 'lucide-static/icons/workflow.svg?raw';
import x from 'lucide-static/icons/x.svg?raw';
import menu from 'lucide-static/icons/menu.svg?raw';
import lock from 'lucide-static/icons/lock.svg?raw';
import share_2 from 'lucide-static/icons/share-2.svg?raw';
import users from 'lucide-static/icons/users.svg?raw';
import landmark from 'lucide-static/icons/landmark.svg?raw';
import briefcase from 'lucide-static/icons/briefcase.svg?raw';
import wrench from 'lucide-static/icons/wrench.svg?raw';
import package_box from 'lucide-static/icons/package.svg?raw';
import truck from 'lucide-static/icons/truck.svg?raw';
import log_out from 'lucide-static/icons/log-out.svg?raw';
import circle_check from 'lucide-static/icons/circle-check.svg?raw';
import circle_alert from 'lucide-static/icons/circle-alert.svg?raw';
import circle_x from 'lucide-static/icons/circle-x.svg?raw';
import circle_help from 'lucide-static/icons/circle-help.svg?raw';
import triangle_alert from 'lucide-static/icons/triangle-alert.svg?raw';
import clock from 'lucide-static/icons/clock.svg?raw';
import hourglass from 'lucide-static/icons/hourglass.svg?raw';
import ban from 'lucide-static/icons/ban.svg?raw';
import circle_slash from 'lucide-static/icons/circle-slash.svg?raw';
import info from 'lucide-static/icons/info.svg?raw';
import panel_left_close from 'lucide-static/icons/panel-left-close.svg?raw';
import panel_left_open from 'lucide-static/icons/panel-left-open.svg?raw';
import file_diff from 'lucide-static/icons/file-diff.svg?raw';

const glyphs = {
  'activity': activity, 'arrow-right': arrow_right, 'book-open': book_open, 'check': check,
  'chevron-right': chevron_right, 'database': database, 'file-text': file_text, 'git-branch': git_branch,
  'git-pull-request': git_pull_request, 'history': history, 'layout-dashboard': layout_dashboard,
  'network': network, 'plus': plus, 'radar': radar, 'search': search, 'shield-check': shield_check,
  'sparkles': sparkles, 'upload': upload, 'workflow': workflow, 'x': x, 'menu': menu,
  'factory': factory, 'package-plus': package_plus, 'lock': lock, 'share-2': share_2, 'users': users,
  'landmark': landmark, 'briefcase': briefcase, 'wrench': wrench, 'package': package_box, 'truck': truck,
  'log-out': log_out, 'circle-check': circle_check, 'circle-alert': circle_alert, 'circle-x': circle_x,
  'circle-help': circle_help, 'triangle-alert': triangle_alert, 'clock': clock, 'hourglass': hourglass,
  'ban': ban, 'circle-slash': circle_slash, 'info': info, 'panel-left-close': panel_left_close,
  'panel-left-open': panel_left_open, 'file-diff': file_diff,
};

export const icon = (name) => `<span class="icon" aria-hidden="true">${glyphs[name] ?? ''}</span>`;
export const esc = (text = '') => String(text ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
export const cap = (value = '') => { const text = String(value ?? ''); return text ? text[0].toUpperCase() + text.slice(1) : ''; };

const STATUS = {
  'review required': ['warning', 'circle-alert', 'Review required'],
  pending: ['warning', 'hourglass', 'Pending'],
  proposed: ['warning', 'clock', 'Proposed'],
  approved: ['ok', 'circle-check', 'Approved'],
  active: ['ok', 'circle-check', 'Active'],
  current: ['ok', 'circle-check', 'Current'],
  updated: ['ok', 'circle-check', 'Updated'],
  'confirmed valid': ['ok', 'circle-check', 'Confirmed valid'],
  rejected: ['neutral', 'circle-x', 'Rejected'],
  superseded: ['neutral', 'history', 'Superseded'],
  historical: ['neutral', 'history', 'Historical'],
  'no longer applicable': ['neutral', 'ban', 'No longer applicable'],
  revoked: ['neutral', 'ban', 'Revoked'],
  expired: ['neutral', 'clock', 'Expired'],
  invalidated: ['warning', 'triangle-alert', 'Invalidated'],
  disputed: ['danger', 'triangle-alert', 'Disputed'],
  useful: ['ok', 'circle-check', 'Marked useful'],
  dismissed: ['neutral', 'circle-slash', 'Marked not useful'],
};

export const status = (value) => {
  const [tone, glyph, label] = STATUS[value] ?? ['neutral', 'info', cap(value || 'unknown')];
  return `<span class="status status-${tone}">${icon(glyph)}${esc(label)}</span>`;
};
export const statusTone = (value) => STATUS[value]?.[0] ?? 'neutral';
export const statusGlyph = (value) => STATUS[value]?.[1] ?? 'info';
export const tag = (text, glyph) => `<span class="tag">${glyph ? icon(glyph) : ''}${esc(text)}</span>`;

const DEPARTMENTS = { hr: ['users', 'HR'], finance: ['landmark', 'Finance'], business: ['briefcase', 'Business'],
  engineering: ['wrench', 'Engineering'], production: ['factory', 'Production'], procurement: ['package', 'Procurement'],
  logistics: ['truck', 'Logistics'] };
export const deptName = (key) => DEPARTMENTS[key]?.[1] ?? cap(key);
export const dept = (key) => `<span class="dept">${icon(DEPARTMENTS[key]?.[0] ?? 'users')}${esc(deptName(key))}</span>`;

export const formatDate = (at) => {
  const value = new Date(at ?? NaN);
  return Number.isNaN(value.getTime()) ? 'Not recorded'
    : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(value);
};
export const time = (at) => formatDate(at) === 'Not recorded' ? 'Not recorded' : `<time datetime="${esc(at)}">${esc(formatDate(at))}</time>`;
// Phone fold: below 768 px a container marked .fold hides its .fold-body parts
// until the toggle is pressed. At 768 px and wider the toggle is hidden and every
// part shows, so wide layouts are unchanged and no resize handling is needed.
// `context` keeps repeated toggles uniquely named for assistive technology.
export const foldToggle = (label, context = '') => `<button type="button" class="button quiet fold-toggle" data-fold aria-expanded="false"${context ? ` aria-label="${esc(`${label}: ${context}`)}"` : ''}>${icon('chevron-right')}<span>${esc(label)}</span><span class="fold-count"></span></button>`;
export const notice = (tone, title, text) => `<div class="notice notice-${tone}">${icon(tone === 'info' ? 'info' : 'triangle-alert')}<div><strong>${esc(title)}</strong><p>${esc(text)}</p></div></div>`;
// One empty-state component: what the area is for, why it is empty, what fills
// it and what happens next. Callers pass only actions the current role may use.
export const empty = (title, detail = '', options = {}) => {
  const structured = detail && typeof detail === 'object';
  const { purpose = '', reason = '', nextAction = '', outcome = '', actionHtml = '' } = structured ? detail : { purpose: detail, actionHtml: options?.actionHtml ?? '' };
  const facts = [['Why it is empty', reason], ['What fills it', nextAction], ['What happens next', outcome]].filter(([, value]) => value);
  return `<div class="empty empty-structured">
    ${emptyWorkflowArt()}
    <div class="empty-copy${facts.length ? ' fold' : ''}">
      <strong class="empty-title">${esc(title)}</strong>
      ${purpose ? `<p class="empty-purpose">${esc(purpose)}</p>` : ''}
      ${facts.length ? `${foldToggle('Why it is empty', title)}<dl class="empty-facts fold-body">${facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}
      ${actionHtml ? `<div class="row-actions">${actionHtml}</div>` : ''}
    </div>
  </div>`;
};
export const inspector = (rows) => `<details class="inspector"><summary>Technical details</summary><dl>${rows
  .filter(([, value]) => value !== undefined && value !== null && value !== '')
  .map(([key, value]) => `<div><dt>${esc(key)}</dt><dd><code>${esc(value)}</code></dd></div>`).join('')}</dl></details>`;
