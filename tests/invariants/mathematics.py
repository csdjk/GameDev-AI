"""Exact symbolic certificates tied to the expressions in the current source tree."""
import ast
import json
import re
from pathlib import Path

from sympy import Matrix, expand, groebner, symbols

ROOT = Path(__file__).resolve().parents[2]
normal = (ROOT / "website/catalog/surface-normal-lab.ts").read_text(encoding="utf8")
c, s, cp, sp, u, v, w = symbols("c s cp sp u v w")
names = {str(x): x for x in (c, s, cp, sp)}

def term(node):
    if isinstance(node, ast.Name):
        return names[node.id]
    if isinstance(node, ast.Constant) and node.value == 0:
        return 0
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
        return -term(node.operand)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
        return term(node.left) * term(node.right)
    raise ValueError(f"Review changed basis expression: {ast.dump(node)}")

basis_body = re.search(r"function viewBasis\b[^{}]*\{(.*?)\n\}", normal, re.S).group(1)
assert "c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch)" in re.sub(r"\s+", "", basis_body)
rows = ast.parse(re.search(r"return (\[\[.*?\]\]);", basis_body).group(1), mode="eval").body.elts
B = Matrix([[term(cell) for cell in row.elts] for row in rows])
G = groebner([c*c+s*s-1, cp*cp+sp*sp-1, u*u+v*v+w*w-1], c, s, cp, sp, u, v, w)
def remainder(expr):
    return G.reduce(expand(expr))[1]

I = Matrix.eye(3)
assert all(remainder(value) == 0 for value in B * B.T - I)
assert remainder(B.det()-1) == 0
assert "point[i]=x*right[i]+y*up[i]+z*toward[i]" in re.sub(r"\s+", "", normal)
assert re.search(r"Math\.sqrt\(Math\.max\(0,\s*1\s*-\s*x\s*\*\s*x\s*-\s*y\s*\*\s*y\)\)",normal)
world = B.T * Matrix([u, v, w])
assert remainder(world.dot(world)-1) == 0
assert all(remainder(x) == 0 for x in B * world - Matrix([u, v, w]))
print("G1/G2: exact real-polynomial certificates: B*B^T=I, det(B)=1, unit normals and projection round trip.")

# Check that the Pages upload and deploy expressions are exactly the ones for
# which the decimal-representation injectivity argument in the report applies.
import yaml
steps = yaml.safe_load((ROOT / ".github/workflows/pages.yml").read_text(encoding="utf8"))["jobs"]["deploy"]["steps"]
def setting(action,key):
    step, = (e for e in steps if e.get("uses","").split("@")[0] == action)
    return step["with"][key]

upload = setting("actions/upload-pages-artifact","name")
deploy = setting("actions/deploy-pages","artifact_name")
assert upload == deploy and re.fullmatch(r"github-pages-\$\{\{\s*github\.run_attempt\s*\}\}", upload)
print("B1: upload and deploy use the same fixed prefix and run_attempt; distinct positive attempts give distinct artifact names.")

# Explicit counter-valuation of the configured CI dependency graph. This is a
# local workflow implication, independent of account-level branch protection.
pages = yaml.safe_load((ROOT / ".github/workflows/pages.yml").read_text(encoding="utf8"))
checks = yaml.safe_load((ROOT / ".github/workflows/regression-properties.yml").read_text(encoding="utf8"))
scripts = json.loads((ROOT / "package.json").read_text(encoding="utf8"))["scripts"]
def on_main_push(flow):
    # PyYAML's default YAML 1.1 loader reads the unquoted key "on" as True.
    events = flow.get("on", flow.get(True, {}))
    return "main" in events.get("push", {}).get("branches", [])

page_steps = [x["run"] for x in steps if "run" in x]
known_page_gates = [
    "npm ci", "node tools/check-community.mjs", "node tools/check-catalog.mjs",
    "node tools/check-unity.mjs", "node tools/check-effect-gallery.mjs",
    "node tools/check-effect-heat.mjs", "npm run build",
    "node tools/check-effect-briefs.mjs --archives",
]
job = pages["jobs"]["deploy"]
independent = (set(pages["jobs"]) == {"deploy"} and not job.get("needs")
               and on_main_push(pages) and on_main_push(checks)
               and not job.get("if") and page_steps == known_page_gates
               and not any("test" in scripts.get(k, "") for k in ("build","prebuild","postbuild"))
               and any(x.get("run") == "npm test" for x in checks["jobs"]["properties"]["steps"]))
print("B4: current workflow allows Pages' local gates to succeed while the separate property job fails:",
      independent, "(no deployment or remote policy query)")
