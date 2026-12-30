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

const sample = `<root><styles><include src="s2r://panorama/styles/base.vcss" /></styles>
<snippets><snippet name="Marker"><Panel id="Foo" /></snippet></snippets>
<CitadelPopupRosterSelect oncancel="CitadelRosterSelectCancel()">
<Panel id="HeroRowContainer"><Panel id="RosterHeroes" /></Panel>
<Panel id="ConfirmButton" onactivate="CitadelRosterSelectConfirm()" />
</CitadelPopupRosterSelect></root>`

func TestBuild(t *testing.T) {
	xml := sample
	if p := os.Getenv("ROSTER_XML"); p != "" {
		data, err := os.ReadFile(p)
		if err != nil {
			t.Fatal(err)
		}
		xml = string(data)
	}
	dir := t.TempDir()
	original, err := panorama.Compile("test", layout, []byte(xml), nil)
	if err != nil {
		t.Fatal(err)
	}
	path, _ := panorama.Compiled(layout)
	var archive bytes.Buffer
	if err := vpk.Write(&archive, fstest.MapFS{path: {Data: original}}); err != nil {
		t.Fatal(err)
	}
	input := filepath.Join(dir, "pak01_dir.vpk")
	if err := os.WriteFile(input, archive.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	if err := run(dir, dir); err != nil {
		t.Fatal(err)
	}
	if err := run(input, dir); !os.IsExist(err) {
		t.Fatalf("expected exclusive write, got %v", err)
	}
	untouched, _ := os.ReadFile(input)
	if !bytes.Equal(archive.Bytes(), untouched) {
		t.Fatal("input modified")
	}
	generated, err := vpk.OpenArchive(filepath.Join(dir, "pak99_dir.vpk"))
	if err != nil {
		t.Fatal(err)
	}
	if len(generated.Names()) != 3 {
		t.Fatal(generated.Names())
	}
	blob, err := generated.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	result, err := panorama.Decompile(blob)
	if err != nil {
		t.Fatal(err)
	}
	for _, part := range []string{"CitadelRosterSelectConfirm()", "CitadelRosterSelectCancel()", "dl_rosters.vcss", "dl_rosters.vjs", "DLRPToggleMenu()", `id="RosterHeroes"`} {
		if strings.Count(result, part) != max(1, strings.Count(xml, part)) {
			t.Errorf("missing or duplicate %q", part)
		}
	}
	js, err := generated.ReadFile("panorama/scripts/dl_rosters.vjs_c")
	if err != nil || bytes.Contains(js, []byte(marker)) || !bytes.Contains(js, []byte("Стрелки")) {
		t.Fatal("missing default presets", err)
	}
	t.Logf("layout %d bytes, compiled mod %v", len(result), generated.Names())
}
func TestGuards(t *testing.T) {
	for _, bad := range []string{"<root/>", sample + sample, strings.Replace(sample, "Foo", "DLRP", 1)} {
		if _, err := patch(bad); err == nil {
			t.Fatal("accepted incompatible layout")
		}
	}
	raw, err := source.ReadFile(config)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"13", "1;quit", "1,", "0", "0001", "1,1"} {
		changed := strings.Replace(string(raw), `"1"`, `"`+id+`"`, 1)
		if _, err := presets([]byte(changed)); err == nil {
			t.Errorf("accepted %q", id)
		}
	}
}
