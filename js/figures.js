// Diagram library: key -> caption. Files are in figures/.
export const FIGURES = {
 "dimensions": "Vernier-style measurement scale",
 "errors": "Accuracy and precision",
 "vectors": "Triangle law of vector addition",
 "graphs": "Velocity–time graph, uniform acceleration",
 "projectile": "Projectile launched from level ground",
 "friction": "Forces on a block on a rough incline",
 "energy": "Potential energy curve and equilibrium",
 "circular": "Velocity and centripetal acceleration",
 "collision": "Head-on collision before and after",
 "torque": "Torque of a force about a pivot",
 "rolling": "Rolling without slipping",
 "gravitation": "Satellite in circular orbit",
 "stress": "Stress–strain curve of a ductile metal",
 "fluid": "Flow through a tube of changing area",
 "surface": "Capillary rise",
 "heat": "Steady-state conduction along a rod",
 "kinetic": "Maxwell speed distribution",
 "pv": "Ideal gas processes on a P–V diagram",
 "shm": "Spring–mass oscillator and pendulum",
 "waves": "Standing waves in open and closed pipes",
 "efield": "Field lines and Gaussian surface",
 "dipole": "Electric dipole",
 "capacitor": "Parallel plate capacitor with dielectric",
 "circuit": "Wheatstone bridge",
 "magnetic": "Charge circling in a uniform field into the page",
 "magnet": "Bar magnet field lines",
 "induction": "Rod moving in a magnetic field",
 "ac": "Series LCR circuit",
 "emwave": "Electromagnetic wave: E, B and direction of travel",
 "optics": "Image formation by a thin convex lens",
 "ydse": "Young’s double slit experiment",
 "photo": "Photoelectric effect: stopping potential vs frequency",
 "bohr": "Bohr energy levels of hydrogen",
 "logic": "Diode symbol and basic logic gates",
 "vernier": "Screw gauge",
 "q-trajectories": "Two ways to hit the same target",
 "q-pulley": "Block on table with hanging block",
 "q-incline": "Body rolling up an incline",
 "q-bubbles": "Two soap bubbles joined by a tube",
 "q-cube": "Charge at the centre of a cube",
 "q-zener": "Zener voltage regulator",
 "q-cells": "Two cells in series with a resistor",
 "q-rl": "Series R–L circuit on AC",
 "q-tir": "Ray meeting a boundary with air",
 "q-planes": "Aircraft A and B (not to scale)",
 "q-stick": "Stick resting on a smooth wall",
 "q-cycle": "Cycle J→K→L→M on a P–V diagram",
 "q-sphere": "Cross-section: line charge (normal to the wire’s axis view) piercing a shell",
 "q-layers": "Capacitor filled with many dielectric layers",
 "q-bar": "Cross-section of the Al bar with Fe core",
 "q-loop": "Square loop entering a field region",
 "q-prism": "Prism with a thin film on one face",
 "q-plate": "Double slit with a glass plate over one slit",
 "q-annulus": "Disc with a concentric hole",
 "q-cylfield": "Field region of radius R and a point at 2R"
};

const RELATIVE_ASSET_DIRS = /^(?:figures|pyq_2k26_p1|vendor)\//;

export function hasFigure(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(FIGURES, key);
}

export function figureCaption(key) {
  return hasFigure(key) ? FIGURES[key] : '';
}

export function figureSrc(key) {
  if (!hasFigure(key)) return '';
  return `./figures/${encodeURIComponent(key)}.svg`;
}

// Normalize local asset paths for GitHub Pages subpath hosting (e.g. /KRLKLM/).
export function resolveAssetUrl(src) {
  if (typeof src !== 'string') return '';
  const trimmed = src.trim();
  if (!trimmed) return '';
  if (/^(?:data:|blob:|https?:|\/\/)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) return trimmed;
  const noLeadingSlash = trimmed.replace(/^\/+/, '');
  if (RELATIVE_ASSET_DIRS.test(noLeadingSlash)) return `./${noLeadingSlash}`;
  return trimmed;
}
