"""Prepare exact engine dependency, refusing to overwrite existing work."""
import json, subprocess, pathlib
root=pathlib.Path(__file__).resolve().parents[1]
lock=json.loads((root/"engine-lock.json").read_text())
path=root/"engine"
def git(*args):
    return subprocess.check_output(["git",*args],text=True).strip()
if not path.exists():
    subprocess.run(["git","clone","--no-checkout","https://github.com/"+lock["repository"]+".git",str(path)],check=True)
    subprocess.run(["git","-C",str(path),"checkout","--detach",lock["commit"]],check=True)
if git("-C",str(path),"rev-parse","HEAD")!=lock["commit"]:
    raise SystemExit("Engine checkout does not match engine-lock.json; use a clean checkout")
if git("-C",str(path),"status","--porcelain"):
    raise SystemExit("Engine checkout contains local changes")
print("Qualified engine pin:",lock["commit"])
