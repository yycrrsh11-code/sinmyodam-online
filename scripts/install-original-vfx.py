import hashlib, pathlib, sys, zipfile
EXPECTED = {
    "shinmyodam-5scriptures-vfx.js": ("4e3a7ddfcb47cde8e1b92e7b9bc768bdae59e655946c291170983627c424ecc7", 6607942, "client/shinmyodam-5scriptures-vfx.js"),
    "pacheon-ilseomchang-vfx.js": ("cc25ba824bb8b6020257b6679e61ced261b6deaa92643cf75673d1a61bc7da0b", 1804676, "client/pacheon-ilseomchang-vfx.js"),
    "spirit-orb-flipbook-4x4.png": ("77af67cd7f1e3e7f0996a0892946e05c6f59cf0e587386260315ae9b45d2e4e6", 5763270, "client/assets/embedded/77af67cd7f1e3e7f0996a0892946e05c6f59cf0e587386260315ae9b45d2e4e6.png"),
}
def install(path):
    with zipfile.ZipFile(path) as z:
        data = {}
        for name, (digest, size, dest) in EXPECTED.items():
            if z.getinfo(name).file_size != size:
                raise ValueError("VFX size mismatch: " + name)
            b = z.read(name)
            if hashlib.sha256(b).hexdigest() != digest:
                raise ValueError("VFX SHA256 mismatch: " + name)
            data[dest] = b
        for dest, b in data.items():
            p = pathlib.Path(dest)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(b)
    print("SMD approved original VFX assets: 3/3 verified")
if __name__ == "__main__":
    install(sys.argv[1])
