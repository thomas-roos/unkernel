// SPDX-License-Identifier: MIT
// Yocto: a Yocto Project build host on Debian. It clones BitBake master, runs
// bitbake-setup for poky-wrynose on qemuarm64 with the Yocto Project's sstate
// mirror and hash equivalence server, and builds core-image-minimal in a tmux
// session (re-running attaches to it). Everything lives on the data disk under
// /data/yocto, so a reload resumes where it stopped. BitBake uses every CPU,
// and parsing is CPU-bound on the emulated user space, so give it as many as
// the host can spare, 4 GiB of memory (the most a wasm32 guest has) and the
// data disk at the browser's quota: ?cpus=12&mem=4096&datasize=10.
// Not master: the sstate mirror has aarch64-host native/cross objects only from
// the autobuilder's qemuarm64-armhost runs, which releases have and master
// outruns, so on master the whole toolchain would build from source.
import type { TerminalApp } from "../types.ts";

const BUILD = `#!/bin/bash
# Sets up /data/yocto once, then builds the image given (core-image-minimal).
# local.conf is written before the first build: any later change to it
# invalidates the parse cache, and parsing takes about 20 minutes here.
set -e
TOP=/data/yocto
IMAGE=\${1:-core-image-minimal}
export LANG=en_US.UTF-8
if ! locale -a | grep -qi '^en_US.utf8$'; then
	sudo sed -i 's/^# *en_US.UTF-8/en_US.UTF-8/' /etc/locale.gen
	sudo locale-gen
fi
[ -d $TOP ] || sudo install -d -o "$(id -u)" -g "$(id -g)" $TOP
cd $TOP
[ -d bitbake ] || git clone --depth 1 https://git.openembedded.org/bitbake
BUILD=$TOP/bitbake-builds/poky-wrynose/build
if [ ! -f $BUILD/conf/toolcfg.conf ]; then
	./bitbake/bin/bitbake-setup --setting default top-dir-prefix $TOP \\
		init --non-interactive poky-wrynose poky-with-sstate machine/qemuarm64 distro/poky
	cat >> $BUILD/conf/local.conf <<'EOF'
# unkernel: a small disk, so delete each recipe's work directory when done
INHERIT += "rm_work"
# unkernel: the network path (a Wisp proxy) sometimes stalls a connection, so
# fail fast, retry more and download less at once; a failed sstate fetch
# otherwise means building that recipe from source
FETCHCMD_wget = "/usr/bin/env wget -t 5 -T 30 --passive-ftp"
BB_NUMBER_THREADS = "6"
EOF
fi
cd $BUILD
. ./init-build-env >/dev/null
time bitbake "$IMAGE"
ls -l tmp/deploy/images/qemuarm64/
`;

export default {
	id: "yocto",
	title: "Yocto",
	desc: "A Yocto Project build host: bitbake-setup, poky wrynose on qemuarm64, from the sstate mirror",
	// A stylised Y in a circle.
	icon: { svg: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m7 6 5 7 5-7M12 13v6"/></g>' },
	colors: ["#4f9fd8", "#0b2a44"],
	needs: { net: true, cpus: 4 },
	files: { "build.sh": { content: BUILD, mode: 0o755 } },
	packages: {
		debian: [
			"build-essential", "chrpath", "cpio", "debianutils", "diffstat", "file", "gawk", "git",
			"iputils-ping", "libacl1", "lz4", "locales", "python3", "python3-git", "python3-jinja2",
			"python3-pexpect", "python3-subunit", "python3-websockets", "socat", "texinfo", "unzip",
			"wget", "xz-utils", "zstd", "tmux",
		],
	},
	commands: ["tmux new -A -s yocto ./build.sh\\; set remain-on-exit on"],
} satisfies TerminalApp;
