/**
 * 서버 컴포넌트(루트 레이아웃)에서 사용하는 인라인 스크립트 — 'use client' 모듈과 분리
 */
import { DEFAULT_THEME, THEMES } from './themes';

/** <head> 인라인 스크립트 — 첫 화면 그리기 전에 테마/글자 크기 적용 (깜빡임 방지) */
export const PREFS_BOOT_SCRIPT = `(function(){try{var c=document.cookie.match(/(?:^|; )dasom_mode=([^;]+)/);var m=c&&c[1]==='demo'?'demo':'live';var p=JSON.parse(localStorage.getItem('dasom:prefs:'+m)||'{}');var h=document.documentElement;var T=${JSON.stringify(
  THEMES.map((t) => t.id),
)};h.dataset.theme=T.indexOf(p.theme)>=0?p.theme:'${DEFAULT_THEME}';h.dataset.font=['sm','md','lg'].indexOf(p.font)>=0?p.font:'md';h.dataset.density=p.density==='simple'?'simple':'standard';h.dataset.motion=['system','on','reduce'].indexOf(p.motion)>=0?p.motion:'system';}catch(e){}})();`;
