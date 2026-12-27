/** Prépare l'essai local : le script que Counter-Strike: Source exécute au chargement de la carte. */
import { matrixAngles, matrixPosition, type Triple } from './attachments.ts';

export type TestKind = 'joueur' | 'arme' | 'objet';
export interface HatPlacement {
  model: string; anchor: string;
  /** « ancrage » : collé au point d'attache. « store » : même calcul que hats.sp du plugin Store. */
  method: 'ancrage' | 'store'; position: Triple; angles: Triple;
}
export interface TestPlan { kind: TestKind; model: string; weapon: string; hat: HatPlacement | null; }

/** Matrice de l'accessoire dans l'ancrage, sous forme de position et d'angles. */
export const placement = (m: readonly number[]): { position: Triple; angles: Triple } => ({ position: matrixPosition(m), angles: matrixAngles(m) });

const WEAPONS: Record<string, string> = { mp5: 'mp5navy', m249para: 'm249', m3super90: 'm3', glock18: 'glock', eq_flashbang: 'flashbang', eq_fraggrenade: 'hegrenade', eq_smokegrenade: 'smokegrenade', '357': 'deagle' };
/** Arme du jeu qui utilise ce modèle, ou chaîne vide. */
export function weaponOf(model: string): string {
  const file = model.toLowerCase().split('/').pop()!.replace(/\.mdl$/, ''), m = /^[vwp]_(?:(rif|pist|snip|shot|mach|smg)_(\w+?)|(eq_\w+?)|(knife)\w*|(c4))(?:_(?:silencer|thrown|mag|dropped|planted))?$/.exec(file);
  if (!m) return '';
  const id = m[2] ?? m[3] ?? m[4] ?? m[5]!;
  return `weapon_${WEAPONS[id] ?? id}`;
}
export function testKind(model: string, bones: string[]): TestKind {
  if (weaponOf(model)) return 'arme';
  return bones.some((b) => /bip01_pelvis$/i.test(b)) && bones.some((b) => /bip01_head/i.test(b)) ? 'joueur' : 'objet';
}

const text = (s: string): string => JSON.stringify(s.replace(/[^\x20-\x7e]/g, ''));
const vec = (kind: string, t: Triple): string => `${kind}(${t.map((v) => (Number.isFinite(v) ? v : 0).toFixed(4)).join(', ')})`;

/** Partie relue chaque seconde par le jeu : on peut déplacer l'accessoire pendant l'essai. */
export function liveScript(plan: TestPlan, stamp: number): string {
  const h = plan.hat;
  return `::CSSMV_DATA <- { stamp = ${stamp}, hat = ${text(h?.model ?? '')}, anchor = ${text(h?.anchor ?? '')}, store = ${h?.method === 'store'}, pos = ${vec('Vector', h?.position ?? [0, 0, 0])}, ang = ${vec('QAngle', h?.angles ?? [0, 0, 0])} };\n`;
}

export function mapScript(plan: TestPlan): string {
  return `// Essai local cree par CSS Model Viewer. Ce dossier est efface a la fin de l'essai.
::CSSMV <- { kind = ${text(plan.kind)}, model = ${text(plan.model)}, weapon = ${text(plan.weapon)}, seen = -1, hats = [], dummy = null, ready = false, armed = false, greeted = false, told = 0 };

// Sens des axes : avant, droite, haut (GetAngleVectors).
CSSMV.Axes <- function(a) {
  local k = PI / 180.0, sp = sin(a.x * k), cp = cos(a.x * k), sy = sin(a.y * k), cy = cos(a.y * k), sr = sin(a.z * k), cr = cos(a.z * k);
  return { f = Vector(cp * cy, cp * sy, -sp), r = Vector(-(sr * sp * cy - cr * sy), -(sr * sp * sy + cr * cy), -sr * cp), u = Vector(cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp) };
}
CSSMV.Prop <- function(model, name, origin, angles) {
  PrecacheModel(model);
  local e = SpawnEntityFromTable("prop_dynamic_override", { targetname = name, model = model, solid = 0, spawnflags = 256, origin = origin, angles = angles });
  return e;
}
CSSMV.Wear <- function(owner) {
  local d = CSSMV_DATA;
  if (d.hat == "" || owner == null || !owner.IsValid()) return;
  local index = owner.LookupAttachment(d.anchor);
  if (index == 0) { printl("CSSMV ancrage absent : " + d.anchor); if (CSSMV.told != d.stamp) { CSSMV.told = d.stamp; ClientPrint(null, 3, "Ancrage absent de ce modele : " + d.anchor); } return; }
  local origin = owner.GetOrigin(), angles = QAngle(0, owner.GetAbsAngles().y, 0);
  if (d.store) {
    angles = QAngle(angles.x + d.ang.x, angles.y + d.ang.y, angles.z + d.ang.z);
    local a = CSSMV.Axes(angles);
    origin = origin + a.r * d.pos.x + a.f * d.pos.y + a.u * d.pos.z;
  }
  local hat = CSSMV.Prop(d.hat, "cssmv_hat", origin, angles);
  hat.AcceptInput("SetParent", "!activator", owner, owner);
  hat.AcceptInput(d.store ? "SetParentAttachmentMaintainOffset" : "SetParentAttachment", d.anchor, owner, owner);
  if (!d.store) { hat.SetLocalOrigin(d.pos); hat.SetLocalAngles(d.ang); }
  CSSMV.hats.append(hat);
  printl("CSSMV accessoire pose sur " + owner);
}
CSSMV.Dress <- function(p) {
  foreach (h in CSSMV.hats) if (h != null && h.IsValid()) h.Kill();
  CSSMV.hats = [];
  CSSMV.Wear(p);
  if (CSSMV.kind == "joueur") CSSMV.Wear(CSSMV.dummy);
}
CSSMV.Tick <- function() {
  local p = GetListenServerHost();
  if (p == null) return 0.5;
  if (p.GetTeam() < 2) { SendToConsole("jointeam 3"); SendToConsole("joinclass 1"); return 1.0; }
  if (!p.IsAlive()) { CSSMV.ready = false; return 0.5; }
  try { IncludeScript("cssmv_live"); } catch (e) {}
  if (!CSSMV.ready) {
    CSSMV.ready = true;
    // Une seconde de delai : le jeu choisit d'abord son propre modele.
    CSSMV.seen = -1;
    return 1.0;
  }
  if (CSSMV.seen == CSSMV_DATA.stamp) return 0.5;
  CSSMV.seen = CSSMV_DATA.stamp;
  if (CSSMV.kind == "joueur") { PrecacheModel(CSSMV.model); p.SetModel(CSSMV.model); }
  if (CSSMV.dummy == null || !CSSMV.dummy.IsValid()) {
    if (CSSMV.kind != "arme") {
      local yaw = p.EyeAngles().y, a = CSSMV.Axes(QAngle(0, yaw, 0)), eye = p.EyePosition(), far = CSSMV.kind == "joueur" ? 90.0 : 80.0;
      local hit = { start = eye, end = eye + a.f * far, ignore = p };
      TraceLineEx(hit);
      if (hit.hit) far = far * hit.fraction - 20.0;
      if (far < 40.0) far = 40.0;
      CSSMV.dummy = CSSMV.Prop(CSSMV.model, "cssmv_dummy", p.GetOrigin() + a.f * far, QAngle(0, yaw + 180.0, 0));
      if (CSSMV.kind == "joueur") CSSMV.dummy.AcceptInput("SetAnimation", "Idle_lower", null, null);
      printl("CSSMV modele pose " + CSSMV.dummy);
    }
  }
  if (CSSMV.weapon != "" && !CSSMV.armed) { CSSMV.armed = true; SendToConsole("give " + CSSMV.weapon); SendToConsole("use " + CSSMV.weapon); }
  CSSMV.Dress(p);
  if (!CSSMV.greeted && (CSSMV.kind == "joueur" || CSSMV_DATA.hat != "")) { CSSMV.greeted = true; SendToConsole("thirdperson"); ClientPrint(null, 3, "Essai CSS Model Viewer : tapez firstperson dans la console pour revenir a la vue normale."); }
  printl("CSSMV pret " + CSSMV_DATA.stamp);
  return 0.5;
}
::CSSMV_DATA <- { stamp = 0, hat = "", anchor = "", store = false, pos = Vector(0, 0, 0), ang = QAngle(0, 0, 0) };
local timer = SpawnEntityFromTable("info_target", { targetname = "cssmv_timer" });
timer.ValidateScriptScope();
timer.GetScriptScope().Tick <- CSSMV.Tick;
AddThinkToEnt(timer, "Tick");
printl("CSSMV demarre");
`;
}
