package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/paralin/modlock/source2/panorama"
	"github.com/paralin/modlock/source2/vpk"
)

const stockInfo = "\ufeff\"GameInfo\"\r\n{\r\n\tFileSystem\r\n\t{\r\n\t\tSearchPaths\r\n\t\t{\r\n\t\t\t// Game citadel/addons\r\n\t\t\tGame_UILanguage citadel_english\r\n\t\t\tGame citadel\r\n\t\t\tGame core\r\n\t\t}\r\n\t}\r\n}\r\n"

func writeFixture(t *testing.T, path string, data []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0644); err != nil {
		t.Fatal(err)
	}
}

func assertFile(t *testing.T, path string, want []byte) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(data, want) {
		t.Fatalf("file mismatch: %s (%v)", path, err)
	}
}

func fixtureVPK(t *testing.T, name string, data []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := vpk.Write(&buf, fstest.MapFS{name: {Data: data}}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func fakeGame(t *testing.T, root string) string {
	t.Helper()
	dir := filepath.Join(root, "game", "citadel")
	xml := sample
	if path := os.Getenv("ROSTER_XML"); path != "" {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		xml = string(raw)
	}
	blob, err := panorama.Compile("original", layout, []byte(xml), nil)
	if err != nil {
		t.Fatal(err)
	}
	name, _ := panorama.Compiled(layout)
	writeFixture(t, filepath.Join(dir, "pak01_dir.vpk"), fixtureVPK(t, name, blob))
	writeFixture(t, filepath.Join(dir, "gameinfo.gi"), []byte(stockInfo))
	writeFixture(t, filepath.Join(root, "game", "bin", "win64", "deadlock.exe"), nil)
	return dir
}

func TestSteamDetection(t *testing.T) {
	root := t.TempDir()
	steam := filepath.Join(root, "Steam")
	library := filepath.Join(root, "Игры Steam")
	game := filepath.Join(library, "steamapps", "common", "Deadlock test")
	fakeGame(t, game)
	writeFixture(t, filepath.Join(steam, "steamapps", "libraryfolders.vdf"), []byte("\"libraryfolders\"\n{\n \"1\"\n {\n \"path\" \""+strings.ReplaceAll(library, "\\", "\\\\")+"\"\n }\n}"))
	writeFixture(t, filepath.Join(library, "steamapps", "appmanifest_1422450.acf"), []byte("\"installdir\" \"Deadlock test\"\n"))
	got := gameRoots(steamGames([]string{steam, steam}))
	if len(got) != 1 || got[0] != game {
		t.Fatal(got)
	}
	if _, err := prepare(steam); err == nil {
		t.Fatal("accepted wrong directory")
	}
}

func TestSearchPaths(t *testing.T) {
	cases := []string{stockInfo, strings.Replace(stockInfo, "Game citadel\r", "\"Game\" \"citadel/addons\" // existing\r\n\t\t\tGame citadel\r", 1), strings.Replace(stockInfo, "Game citadel\r", "Mod citadel\r\n\t\t\tGame citadel\r", 1)}
	if path := os.Getenv("GAMEINFO_GI"); path != "" {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		cases = append(cases, string(data))
	}
	for _, input := range cases {
		got, err := withAddons([]byte(input))
		if err != nil {
			t.Fatal(err)
		}
		next, err := withAddons(got)
		if err != nil || !bytes.Equal(next, got) {
			t.Fatal("not idempotent", err)
		}
		if !strings.Contains(string(got), "citadel/addons") || !strings.Contains(string(got), "Mod") {
			t.Fatal("missing mount")
		}
	}
	out, _ := withAddons([]byte(stockInfo))
	want := strings.Replace(stockInfo, "Game citadel\r", "Game\t\t\t\tcitadel/addons\r\n\t\t\tMod\t\t\t\tcitadel\r\n\t\t\tGame citadel\r", 1)
	if string(out) != want {
		t.Fatalf("unexpected edit %q", out)
	}
	for _, bad := range []string{"Game citadel", stockInfo + stockInfo, strings.Replace(stockInfo, "Game core", "Game citadel/addons", 1), stockInfo + "{"} {
		if _, err := withAddons([]byte(bad)); err == nil {
			t.Fatal("accepted broken layout")
		}
	}
}

func TestInstallAndRepeat(t *testing.T) {
	root := t.TempDir()
	dir := fakeGame(t, root)
	original, _ := os.ReadFile(filepath.Join(dir, "pak01_dir.vpk"))
	other := fixtureVPK(t, "panorama/test.vcss_c", []byte("another mod"))
	otherPath := filepath.Join(dir, "addons", "pak01_dir.vpk")
	writeFixture(t, otherPath, other)
	plan, err := prepare(root)
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(plan.mod.path) != "pak02_dir.vpk" {
		t.Fatal(plan.mod.path)
	}
	assertFile(t, plan.info.path, []byte(stockInfo))
	if _, err := os.Stat(plan.mod.path); !os.IsNotExist(err) {
		t.Fatal("wrote before confirmation")
	}
	backup, err := plan.install(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	assertFile(t, filepath.Join(backup, "gameinfo.gi"), []byte(stockInfo))
	assertFile(t, plan.info.path, plan.info.after)
	assertFile(t, plan.mod.path, plan.mod.after)
	assertFile(t, otherPath, other)
	assertFile(t, filepath.Join(dir, "pak01_dir.vpk"), original)
	again, err := prepare(root)
	if err != nil {
		t.Fatal(err)
	}
	if again.mod.path != plan.mod.path || again.mod.changed() || again.info.changed() {
		t.Fatal("reinstall changed files")
	}
}

func TestUpgradeAndPreserve(t *testing.T) {
	root := t.TempDir()
	dir := fakeGame(t, root)
	oldPath := filepath.Join(dir, "addons", "pak47_dir.vpk")
	previous, err := build(strings.Replace(sample, "Marker", "OldMarker", 1), []byte("{\"std\":[[\"Мой состав\",\"1,7,13\",\"\",\"\"]],\"rank\":[],\"brawl\":[]}"))
	if err != nil {
		t.Fatal(err)
	}
	writeFixture(t, oldPath, previous)
	plan, err := prepare(root)
	if err != nil {
		t.Fatal(err)
	}
	if plan.mod.path != oldPath || !plan.mod.changed() {
		t.Fatal("did not update the existing mod")
	}
	backup, err := plan.install(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	assertFile(t, filepath.Join(backup, "pak47_dir.vpk"), previous)
	_, saved, err := addonTarget(filepath.Dir(oldPath))
	if err != nil || !bytes.Contains(saved, []byte("Мой состав")) {
		t.Fatal("lost presets", err)
	}
	writeFixture(t, filepath.Join(dir, "addons", "pak48_dir.vpk"), previous)
	if _, err := prepare(root); err == nil {
		t.Fatal("did not detect duplicate")
	}
}

func TestConflictsAndUnwritableBackup(t *testing.T) {
	root := t.TempDir()
	dir := fakeGame(t, root)
	plan, err := prepare(root)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := plan.install(plan.info.path); err == nil {
		t.Fatal("expected backup error")
	}
	if _, err := os.Stat(plan.mod.path); !os.IsNotExist(err) {
		t.Fatal("installed without backup")
	}
	xmlName, _ := panorama.Compiled(layout)
	conflict := fixtureVPK(t, xmlName, []byte("another mod"))
	writeFixture(t, plan.mod.path, conflict)
	if _, err := plan.install(t.TempDir()); err == nil {
		t.Fatal("overwrote a new file")
	}
	if _, err := prepare(root); err == nil {
		t.Fatal("missed conflict")
	}
	assertFile(t, plan.mod.path, conflict)
	assertFile(t, filepath.Join(dir, "gameinfo.gi"), []byte(stockInfo))
}

func TestPreviousRelease(t *testing.T) {
	path := os.Getenv("LEGACY_VPK")
	if path == "" {
		t.Skip("set LEGACY_VPK to an archive from the previous release")
	}
	archive, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	dir := fakeGame(t, root)
	previous := filepath.Join(dir, "addons", "pak49_dir.vpk")
	writeFixture(t, previous, archive)
	plan, err := prepare(root)
	if err != nil {
		t.Fatal(err)
	}
	if plan.mod.path != previous || !plan.mod.changed() {
		t.Fatal("old version not detected")
	}
	_, before, err := addonTarget(filepath.Dir(previous))
	if err != nil {
		t.Fatal(err)
	}
	backup, err := plan.install(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	assertFile(t, filepath.Join(backup, "pak49_dir.vpk"), archive)
	_, after, err := addonTarget(filepath.Dir(previous))
	if err != nil || !bytes.Equal(before, after) {
		t.Fatal("previous embedded presets changed", err)
	}
}
