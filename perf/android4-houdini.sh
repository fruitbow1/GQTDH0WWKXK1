#!/bin/sh
# Run from the stock initramfs, after mounting /data and before switch_root.
[ ! -c /dev/ttyS0 ] || exec >/dev/ttyS0 2>&1
set -eu
umask 022
root=/android
rc=$root/init.x86.rc
arm=$root/system/lib/arm
data=$root/data
donor=$data/v86-arm-kitkat-v1
share=$root/mnt/v86-arm-import
hash=f7f60aedce2a137b6350e7ae5fe72cc07866d50d0a1645aaa819c6b345f40333
tmp=
mounted=
say() { echo "v86-arm: $*"; }
fail() { say "$*"; exit 1; }
cleanup() {
    [ -z "$mounted" ] || umount "$share"
    [ -z "$tmp" ] || rm -rf "$tmp"
}
trap cleanup EXIT
say begin
old='service enable_houdini /system/bin/enable_houdini'
new='service enable_houdini /system/xbin/busybox true'
grep -Fqx "$old" "$rc" || fail 'stock init service did not match'
sed -i "s|^$old\$|$new|" "$rc" || fail 'could not replace stock init service'
grep -Fqx "$new" "$rc" || fail 'stock init service was not replaced'
awk '$2=="/android/data" && $3=="ext4" { ok=1 } END { exit !ok }' /proc/mounts ||
    fail 'prepared ext4 data disk required'
[ -d "$arm" ] || fail 'stock ARM directory missing'
[ ! -L "$donor" ] || fail 'invalid staged runtime directory'
if [ -d "$donor" ] && [ ! -L "$donor/.verified" ] && [ -f "$donor/.verified" ] &&
   grep -Fqx "$hash" "$donor/.verified"; then
    say 'using existing runtime on data disk'
else
    [ ! -e "$donor" ] || fail 'invalid staged runtime directory'
    case "${V86SHARE:-}" in sda|sdb) disk=/dev/$V86SHARE ;; *) fail 'Houdini archive share missing' ;; esac
    [ -b "$disk" ] || fail 'share block device missing'
    mkdir -p "$share" || fail 'could not create private share mount point'
    mount -t vfat -o ro,nodev,nosuid,noexec "$disk" "$share" || fail 'could not mount read-only share'
    mounted=1
    file=$share/houdini.tgz
    [ -f "$file" ] || fail 'houdini.tgz missing from Android Share'
    say 'verifying local archive'
    printf '%s  %s\n' "$hash" "$file" | sha256sum -c - || fail 'Houdini archive hash mismatch'
    say 'staging runtime on data disk'
    tmp=$(mktemp -d "$data/.v86-arm.XXXXXX") || fail 'could not create staging directory'
    bzcat "$file" | tar -xf - -C "$tmp" || fail 'archive extraction failed'
    for name in libdvm_houdini.so libhoudini.so libc.so linker; do
        [ -s "$tmp/$name" ] || fail "incomplete donor: $name"
    done
    cp "$arm/check.xml" "$arm/cpuinfo" "$tmp/" || fail 'could not retain stock ARM configuration'
    chown -R 0:0 "$tmp" || fail 'could not set root ownership'
    chmod 0755 "$tmp" "$tmp/linker" || fail 'could not set runtime permissions'
    printf '%s\n' "$hash" > "$tmp/.verified" || fail 'could not record validated donor'
    mv "$tmp" "$donor" || fail 'could not publish runtime'
    tmp=
    umount "$share" || fail 'could not release temporary share mount'
    mounted=
    rmdir "$share"
fi
for name in libdvm_houdini.so libhoudini.so libc.so linker; do
    [ ! -L "$donor/$name" ] && [ -s "$donor/$name" ] || fail "runtime file missing: $name"
done
mount --bind "$donor" "$arm" || fail 'could not bind runtime into system'
mount -o remount,bind,ro,nodev,nosuid "$donor" "$arm" || {
    umount "$arm"
    fail 'could not make runtime mount read-only'
}
# KitKat's package manager recognizes ARM fallback installs when the primary
# ABI is x86 and the stock secondary ARM ABI is present. Init reads the
# ramdisk defaults before the build.prop value of "none" on this ISO.
printf '\nro.product.cpu.abi=x86\n' >> "$root/default.prop" || {
    umount "$arm"
    fail 'could not configure the Android package installer'
}
say 'runtime mounted before zygote'
exit 0
