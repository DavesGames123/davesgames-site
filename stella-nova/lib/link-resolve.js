// ============================================================================
//  LINK RESOLVE  ·  lib/link-resolve.js — find the page that a link names
// ----------------------------------------------------------------------------
//  The shell routes by the URL hash: /stella-nova/#<key>[/<route>]. A link
//  that a person types or an app changes does not always have the exact key.
//  Before this file, each such link opened the home page. Examples:
//
//    #black-hole, #BlackHole, #Black%20Hole      the label, not the key
//    #blackhole?utm_source=x, #blackhole&t=1     text that an app added
//    /blackhole, /stella-nova/black-hole/        a path with no file (404)
//
//  This file maps such text to a registered key. It has no page list of its
//  own: the caller gives the tables (PAGES and LABELS of the shell, or the
//  result of tables()).
//
//  API (window.snLink)
//    fold(text)                  lower case, no accents, letters and digits only
//    resolve(id, pages, labels)  the key for id, or null. Order: the exact key,
//                                the key after decode and cut, a folded key,
//                                a folded label. A folded text that fits two
//                                keys gives null.
//    fromPath(pathname, pages, labels)
//                                {key, sub} for a URL path, or null. It tries
//                                the last path part first. The parts
//                                stella-nova, pages and index.html are ignored.
//    tables()                    {pages, labels} from lib/nav-data.js (snPages
//                                and SN_HIDDEN), for a caller that is not the
//                                shell (404.html)
//
//  Classic script. tables() needs lib/nav-data.js first.
//  tools/link-check.mjs tests it in node.
//
//  grep -n targets
//    text fold ............ "function fold"
//    key lookup ........... "function resolve"
//    path lookup .......... "function fromPath"
// ============================================================================
(function (w) {
'use strict';

function fold(t) {
  var s = String(t == null ? '' : t);
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// The folded index of one table set. The shell tables do not change after
// load, so one index per pages object is sufficient.
var memo = null;
function index(pages, labels) {
  if (memo && memo.pages === pages) return memo.map;
  var map = {}, k, f;
  var put = function (text, key) {
    f = fold(text);
    if (!f) return;
    if (map[f] === undefined) map[f] = key;
    else if (map[f] !== key) map[f] = null;      // two pages: no answer
  };
  for (k in pages) put(k, k);
  // A label never replaces a key that has the same folded text.
  var keyFold = {};
  for (k in pages) keyFold[fold(k)] = 1;
  for (k in (labels || {})) { if (pages[k] && !keyFold[fold(labels[k])]) put(labels[k], k); }
  memo = { pages: pages, map: map };
  return map;
}

function resolve(id, pages, labels) {
  if (id == null || !pages) return null;
  var s = String(id);
  if (pages[s]) return s;
  try { s = decodeURIComponent(s); } catch (e) {}
  s = s.replace(/^[#/\s]+/, '');
  // Cut the text that an app adds after the key: a query, a text fragment.
  s = s.split(/[?&=]|:~:/)[0].replace(/[/\s]+$/, '');
  if (pages[s]) return s;
  var f = fold(s);
  if (!f || f === 'home') return null;
  return index(pages, labels)[f] || null;
}

var SKIP = { 'stella-nova': 1, 'pages': 1, 'index.html': 1, '': 1 };
function fromPath(pathname, pages, labels) {
  var parts = String(pathname || '').split('/').filter(function (p) { return !SKIP[p.toLowerCase()]; });
  for (var i = parts.length - 1; i >= 0; i--) {
    var key = resolve(parts[i].replace(/\.html?$/i, ''), pages, labels);
    if (key) return { key: key, sub: parts.slice(i + 1).join('/') };
  }
  return null;
}

function tables() {
  var pages = {}, labels = {};
  try { (w.snPages ? w.snPages() : []).forEach(function (p) { pages[p.key] = p.path; labels[p.key] = p.label; }); } catch (e) {}
  (w.SN_HIDDEN || []).forEach(function (p) { pages[p[0]] = 'pages/' + (p[2] || p[0]) + '/index.html'; labels[p[0]] = p[1]; });
  return { pages: pages, labels: labels };
}

w.snLink = { fold: fold, resolve: resolve, fromPath: fromPath, tables: tables };
})(typeof window !== 'undefined' ? window : globalThis);
