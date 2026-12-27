/**
 * Crisp illustrated inline SVG icon library for resources, tools, trades & HUD actions.
 * Scaled cleanly at 24px-32px so inventory, hotbar, crafting cards & buttons look rich and readable on mobile & PC.
 */
const SVG_PATHS: Record<string, string> = {
  // Raw & refined resources (13)
  wood: `<rect x="4" y="9" width="16" height="7" rx="3" fill="#a86a35" stroke="#5e3616" stroke-width="1.6"/><ellipse cx="18" cy="12.5" rx="2.3" ry="3.3" fill="#dfb074" stroke="#5e3616" stroke-width="1.3"/><path d="M7 11.5h6M6 14h4" stroke="#6f411b" stroke-width="1.2" stroke-linecap="round"/>`,
  stone: `<path d="M5 17l2-7 5-4 6 2 2 6-3 4z" fill="#9eaab2" stroke="#4f5c64" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 10l5 2 6-4" fill="none" stroke="#cfd8de" stroke-width="1.4" stroke-linejoin="round"/>`,
  flint: `<path d="M12 3l6 8-3 10H9L6 11z" fill="#6f7c86" stroke="#2d3740" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 3l1 10-4 8" fill="none" stroke="#a6b5c0" stroke-width="1.4"/><path d="M12 13l5-2" stroke="#424d56" stroke-width="1.3"/>`,
  plant: `<path d="M12 21V9" stroke="#2f7037" stroke-width="2" stroke-linecap="round"/><path d="M12 16c-5 0-7-3-7-7 4 0 7 2 7 7z" fill="#63c46c" stroke="#2f7037" stroke-width="1.4"/><path d="M12 12c4 0 7-3 7-7-4 0-7 2-7 7z" fill="#82dc84" stroke="#2f7037" stroke-width="1.4"/>`,
  berry: `<path d="M12 7c1-3 3-4 5-4-1 2-2 3-4 4" stroke="#3c7a3e" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="9" cy="14" r="4.3" fill="#e64e66" stroke="#852031" stroke-width="1.4"/><circle cx="15" cy="13.5" r="4" fill="#f06277" stroke="#852031" stroke-width="1.4"/><circle cx="12" cy="17.5" r="3.6" fill="#d93e57" stroke="#852031" stroke-width="1.3"/><circle cx="8" cy="12.5" r="1.1" fill="#ffb8c2"/><circle cx="14" cy="12" r="1" fill="#ffb8c2"/>`,
  mushroom: `<path d="M9 13h6l1 7H8z" fill="#f1e1bf" stroke="#7d6033" stroke-width="1.4" stroke-linejoin="round"/><path d="M4 13c0-5 3.6-8.5 8-8.5s8 3.5 8 8.5z" fill="#f0a830" stroke="#8a5210" stroke-width="1.5" stroke-linejoin="round"/><circle cx="9.5" cy="9.5" r="1.4" fill="#ffe7ad"/><circle cx="14.5" cy="10.2" r="1.1" fill="#ffe7ad"/>`,
  crystal: `<path d="M12 2l6 6-2 13H8L6 8z" fill="#21b8ff" stroke="#0c558c" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 2v19M6 8l6 3 6-3" fill="none" stroke="#9cf2ff" stroke-width="1.3"/>`,
  meat: `<path d="M6 15c-2-3 1-8 6-9 5-1 8 2 7 6-1 4-4 7-9 7-1.6 0-3-1.2-4-4z" fill="#c85346" stroke="#6c221b" stroke-width="1.5"/><circle cx="11" cy="12" r="2.2" fill="#f4e6d8" stroke="#6c221b" stroke-width="1.2"/><path d="M15 9.5c1.2 1.2 1.6 2.8 1 4.2" fill="none" stroke="#eb8f85" stroke-width="1.4" stroke-linecap="round"/>`,
  fish: `<path d="M3 12s4-5.5 10-5.5S20 12 20 12s-1 5.5-7 5.5S3 12 3 12z" fill="#4fa8c9" stroke="#1e566e" stroke-width="1.5"/><path d="M18 12l4-4v8z" fill="#3a89a8" stroke="#1e566e" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="11" r="1.2" fill="#102530"/><path d="M12 8.5c-1 2.2-1 4.8 0 7" fill="none" stroke="#8fd4ed" stroke-width="1.3"/>`,
  leather: `<path d="M7 4h10l2 4-1 12H6L5 8z" fill="#9c663d" stroke="#4f2e17" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 8h8M8 12h6M9 16h5" stroke="#c89062" stroke-width="1.3" stroke-linecap="round"/>`,
  plank: `<rect x="3" y="5" width="18" height="5.5" rx="1.2" fill="#dfb074" stroke="#6c451d" stroke-width="1.4"/><rect x="3" y="13.5" width="18" height="5.5" rx="1.2" fill="#cc995a" stroke="#6c451d" stroke-width="1.4"/><path d="M6 7.7h11M7 16.2h9" stroke="#8a5a2b" stroke-width="1.1"/>`,
  cut_stone: `<rect x="3" y="6" width="11" height="5.5" rx="1" fill="#c7d2d9" stroke="#4f5e66" stroke-width="1.4"/><rect x="14" y="6" width="7" height="5.5" rx="1" fill="#b4c0c7" stroke="#4f5e66" stroke-width="1.4"/><rect x="3" y="12.5" width="7" height="5.5" rx="1" fill="#b4c0c7" stroke="#4f5e66" stroke-width="1.4"/><rect x="10" y="12.5" width="11" height="5.5" rx="1" fill="#cfd9df" stroke="#4f5e66" stroke-width="1.4"/>`,
  rope: `<circle cx="12" cy="12" r="7.5" fill="none" stroke="#c2ab69" stroke-width="3.6"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#6f5a28" stroke-width="1.1" stroke-dasharray="3 2.5"/><path d="M16 17l3.5 3.5" stroke="#c2ab69" stroke-width="2.6" stroke-linecap="round"/>`,

  // Craftable Tools & Weapons (6)
  tool_stick: `<path d="M5 19L19 5" stroke="#8f5d32" stroke-width="4.2" stroke-linecap="round"/><path d="M5 19L19 5" stroke="#c99563" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="4 3"/>`,
  tool_spear: `<path d="M4 20l12-12" stroke="#87562d" stroke-width="2.6" stroke-linecap="round"/><path d="M15 9l6-6-2 7-3-2z" fill="#90a0aa" stroke="#303b42" stroke-width="1.4" stroke-linejoin="round"/><path d="M13.5 10.5l2 2" stroke="#d4b575" stroke-width="2.2"/>`,
  tool_axe: `<path d="M5 20L17 8" stroke="#8a562d" stroke-width="2.8" stroke-linecap="round"/><path d="M13 5c3-2 7 0 8 4l-4 3-5-4z" fill="#9ba9b2" stroke="#3a454d" stroke-width="1.5" stroke-linejoin="round"/>`,
  tool_pickaxe: `<path d="M5 19L16 8" stroke="#8a562d" stroke-width="2.6" stroke-linecap="round"/><path d="M10 4c4-1 8 1 10 6l-2.5 1c-1.5-3-3.5-4.5-6.5-4.5z" fill="#899aa4" stroke="#303b42" stroke-width="1.4" stroke-linejoin="round"/>`,
  tool_rod: `<path d="M4 20L15 5c2 0 4 2 4 6" fill="none" stroke="#a6723e" stroke-width="2.4" stroke-linecap="round"/><path d="M19 11v6.5" stroke="#e4ddc2" stroke-width="1.3"/><circle cx="19" cy="18" r="2" fill="#e65353" stroke="#fff" stroke-width="0.9"/>`,
  tool_shield: `<path d="M12 3l8 3v6c0 5-3.6 8.3-8 9.5C7.6 20.3 4 17 4 12V6z" fill="#a86d3a" stroke="#533317" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 3v18M4 11h16" stroke="#c99563" stroke-width="1.6"/>`,

  // HUD action / status icons
  heart: `<path d="M12 20.5S4 15.2 4 9.2A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.6c0 6-8 11.3-8 11.3z" fill="#ef5368" stroke="#fff" stroke-width="1.4"/>`,
  crate: `<rect x="3" y="4" width="18" height="16" rx="2.5" fill="#b87c42" stroke="#593616" stroke-width="1.5"/><path d="M3 10h18M8 4v16M16 4v16" stroke="#593616" stroke-width="1.4"/><rect x="10" y="9" width="4" height="3" rx="0.6" fill="#f5c762"/>`,
  villager: `<circle cx="12" cy="7.5" r="3.6" fill="#f2cbb0" stroke="#4f3322" stroke-width="1.4"/><path d="M5.5 20c0-4 2.8-6.5 6.5-6.5s6.5 2.5 6.5 6.5z" fill="#4cc29c" stroke="#1e5c48" stroke-width="1.4"/>`,
  trophy: `<path d="M7 4h10v6a5 5 0 0 1-10 0V4z" fill="#f6c758" stroke="#8f6314" stroke-width="1.4"/><path d="M12 15v4M8 20h8M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" fill="none" stroke="#f6c758" stroke-width="1.6" stroke-linecap="round"/>`,
  sword: `<path d="M5 19l4-4M19 5l-9 9M14 4l6 6M7 13l4 4" fill="none" stroke="#f6f1e4" stroke-width="2.2" stroke-linecap="round"/>`,
  map: `<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="1.8"/>`,
  wool: `<circle cx="9" cy="12" r="4.5" fill="#f3efe6" stroke="#8a8275" stroke-width="1.3"/><circle cx="15" cy="12" r="4.5" fill="#f7f4ed" stroke="#8a8275" stroke-width="1.3"/><circle cx="12" cy="9" r="4.4" fill="#fffdf8" stroke="#8a8275" stroke-width="1.3"/><circle cx="12" cy="15" r="4.2" fill="#ece6da" stroke="#8a8275" stroke-width="1.3"/>`,
  blocks: `<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" fill="#c98e53" stroke="#533317" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" fill="none" stroke="#533317" stroke-width="1.4"/>`,
  mii: `<circle cx="12" cy="8.5" r="4.2" fill="#f4cbb0" stroke="#4f3322" stroke-width="1.4"/><circle cx="10.4" cy="8" r="0.8" fill="#1b1411"/><circle cx="13.6" cy="8" r="0.8" fill="#1b1411"/><path d="M10.2 10.2c.6.8 3 .8 3.6 0" stroke="#9e3232" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M6 20c0-3.5 2.7-6 6-6s6 2.5 6 6z" fill="#2e9c78" stroke="#164f3c" stroke-width="1.4"/>`,
  mp: `<circle cx="9" cy="8" r="3" fill="#8ef4ff" stroke="#184e59" stroke-width="1.3"/><circle cx="16" cy="9" r="2.6" fill="#f4c668" stroke="#593f14" stroke-width="1.3"/><path d="M3.5 19c0-2.8 2.5-5 5.5-5s5.5 2.2 5.5 5z" fill="#8ef4ff" stroke="#184e59" stroke-width="1.3"/><path d="M14 19c.2-2.2 1.8-4 4-4s3 1.8 3 4z" fill="#f4c668" stroke="#593f14" stroke-width="1.3"/>`,
  save: `<path d="M5 3h11l3 3v15H5V3z" fill="#e5d6b5" stroke="#5c4620" stroke-width="1.5" stroke-linejoin="round"/><rect x="8" y="3" width="6" height="5" fill="#9eaab2" stroke="#5c4620" stroke-width="1.2"/><rect x="8" y="13" width="8" height="6" fill="#fffaf0" stroke="#5c4620" stroke-width="1.2"/>`,
};

export function iconSvg(id: string, size = 24): string {
  const inner = SVG_PATHS[id] || `<circle cx="12" cy="12" r="7" fill="#4cc29c"/>`;
  return `<svg class="outa-ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}
