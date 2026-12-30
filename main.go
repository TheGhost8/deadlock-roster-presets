// Build an overlay using the player's own roster layout. Never write into the game.
package main

import (
	"bufio"
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing/fstest"
	"unicode/utf8"

	"github.com/paralin/modlock/source2/panorama"
	"github.com/paralin/modlock/source2/vpk"
)

//go:embed panorama
var source embed.FS

const layout = "panorama/layout/popups/citadel_popup_roster_select.xml"
const script = "panorama/scripts/dl_rosters.js"
const style = "panorama/styles/dl_rosters.css"
const config = "panorama/scripts/presets.json"
const marker = "/*DLRP_DEFAULTS*/null"

func patch(xml string) (string, error) {
	for _, tag := range []string{"</styles>", "</CitadelPopupRosterSelect>", `id="RosterHeroes"`, `id="HeroRowContainer"`} {
		if strings.Count(xml, tag) != 1 {
			return "", fmt.Errorf("unsupported roster layout, expected one %s", tag)
		}
	}
	if strings.Contains(xml, "DLRP") {
		return "", errors.New("already modified layout")
	}
	panel, err := source.ReadFile("panorama/layout/rosters.xml")
	if err != nil {
		return "", err
	}
	js := `<include src="s2r://panorama/scripts/dl_rosters.vjs" />`
	css := `<include src="s2r://panorama/styles/dl_rosters.vcss" />`
	if strings.Contains(xml, "</scripts>") {
		xml = strings.Replace(xml, "</scripts>", js+"</scripts>", 1)
		js = ""
	} else {
		js = "<scripts>" + js + "</scripts>"
	}
	xml = strings.Replace(xml, "</styles>", css+"</styles>"+js, 1)
	return strings.Replace(xml, "</CitadelPopupRosterSelect>", string(panel)+"</CitadelPopupRosterSelect>", 1), nil
}

var ids = regexp.MustCompile(`^[1-9][0-9]{0,4}$`)
var title = regexp.MustCompile(`^[a-zA-Zа-яА-ЯёЁ0-9 ._+&-]{1,20}$`)

func presets(raw []byte) ([]byte, error) {
	var parts map[string]json.RawMessage
	if err := json.Unmarshal(bytes.TrimPrefix(raw, []byte{0xef, 0xbb, 0xbf}), &parts); err != nil {
		return nil, err
	}
	// Snapshot rows contain wins and games, optionally followed by the 11
	// nullable metrics in selection.js. The editor omits player IDs and matches.
	output := map[string]any{}
	if snapshot, ok := parts["stats"]; ok {
		var stats map[string]map[string][]*float64
		if err := json.Unmarshal(snapshot, &stats); err != nil || stats == nil {
			return nil, errors.New("invalid stats")
		}
		for mode, rows := range stats {
			if (mode != "std" && mode != "rank" && mode != "brawl") || rows == nil {
				return nil, errors.New("invalid stats mode")
			}
			for id, pair := range rows {
				if !ids.MatchString(id) || (len(pair) != 2 && len(pair) != 13) || pair[0] == nil || pair[1] == nil ||
					math.Trunc(*pair[0]) != *pair[0] || math.Trunc(*pair[1]) != *pair[1] ||
					*pair[1] < 1 || *pair[1] > 10000000 || *pair[0] < 0 || *pair[0] > *pair[1] {
					return nil, fmt.Errorf("invalid stats for %s hero %s", mode, id)
				}
				for _, value := range pair[2:] {
					if value != nil && *value < 0 {
						return nil, fmt.Errorf("invalid metric for %s hero %s", mode, id)
					}
				}
			}
		}
		output["stats"] = stats
		delete(parts, "stats")
	}
	if len(parts) != 3 {
		return nil, errors.New("expected std, rank and brawl")
	}
	for _, mode := range []string{"std", "rank", "brawl"} {
		var entries [][]string
		if err := json.Unmarshal(parts[mode], &entries); err != nil || entries == nil {
			return nil, fmt.Errorf("%s: expected a preset list", mode)
		}
		output[mode] = entries
		for i, s := range entries {
			if len(s) != 4 || !title.MatchString(s[0]) || strings.TrimSpace(s[0]) == "" {
				return nil, fmt.Errorf("%s %d: invalid slot or name", mode, i+1)
			}
			seen := map[string]bool{}
			for _, group := range s[1:] {
				if group == "" {
					continue
				}
				for _, id := range strings.Split(group, ",") {
					if !ids.MatchString(id) || seen[id] {
						return nil, fmt.Errorf("%s %d: invalid or repeated ID %q", mode, i+1, id)
					}
					seen[id] = true
				}
			}
			if len(seen) > 64 || (len(seen) > 0 && len(seen) < 3) {
				return nil, fmt.Errorf("%s %d: expected 3 to 64 heroes or an empty slot", mode, i+1)
			}
		}
	}
	return json.Marshal(output)
}

func build(xml string, raw []byte) ([]byte, error) {
	patched, err := patch(xml)
	if err != nil {
		return nil, err
	}
	data, err := presets(raw)
	if err != nil {
		return nil, fmt.Errorf("presets.json: %w", err)
	}
	files := fstest.MapFS{}
	for _, name := range []string{layout, script, style} {
		src := []byte(patched)
		if name != layout {
			src, err = source.ReadFile(name)
			if err != nil {
				return nil, err
			}
		}
		if name == script {
			if bytes.Count(src, []byte(marker)) != 1 {
				return nil, errors.New("missing presets marker")
			}
			engine, err := source.ReadFile("panorama/scripts/selection.js")
			if err != nil {
				return nil, err
			}
			online, err := source.ReadFile("panorama/scripts/online.js")
			if err != nil {
				return nil, err
			}
			src = append(append(engine, online...), bytes.Replace(src, []byte(marker), data, 1)...)
		}
		compiled, err := panorama.Compile("rosters", name, src, nil)
		if err != nil {
			return nil, err
		}
		dest, _ := panorama.Compiled(name)
		files[dest] = &fstest.MapFile{Data: compiled}
	}
	var out bytes.Buffer
	if err := vpk.Write(&out, files); err != nil {
		return nil, err
	}
	// Round-trip the actual archive before offering it for installation.
	unpacked, err := vpk.Files(out.Bytes())
	if err != nil {
		return nil, err
	}
	for name, file := range files {
		if !bytes.Equal(unpacked[name], file.Data) {
			return nil, fmt.Errorf("VPK mismatch: %s", name)
		}
		decoded, err := panorama.DecompileFile(name, unpacked[name])
		if err != nil {
			return nil, err
		}
		if !utf8.Valid(decoded) || !bytes.Contains(decoded, []byte("DLRP")) {
			return nil, fmt.Errorf("bad resource: %s", name)
		}
	}
	return out.Bytes(), nil
}

func run(input, folder string) error {
	if info, err := os.Stat(input); err == nil && info.IsDir() {
		for _, sub := range []string{"game/citadel", "citadel", ""} {
			p := filepath.Join(input, sub, "pak01_dir.vpk")
			if _, err := os.Stat(p); err == nil {
				input = p
				break
			}
		}
	}
	archive, err := vpk.OpenArchive(input)
	if err != nil {
		return err
	}
	path, _ := panorama.Compiled(layout)
	original, err := archive.ReadFile(path)
	if err != nil {
		return err
	}
	xml, err := panorama.Decompile(original)
	if err != nil {
		return err
	}
	raw, err := os.ReadFile(filepath.Join(folder, "presets.json"))
	if errors.Is(err, os.ErrNotExist) {
		raw, err = source.ReadFile(config)
	}
	if err != nil {
		return err
	}
	data, err := build(xml, raw)
	if err != nil {
		return err
	}
	dest := filepath.Join(folder, "pak99_dir.vpk")
	f, err := os.OpenFile(dest, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	fmt.Println("OK:", dest)
	return nil
}

func main() {
	exe, err := os.Executable()
	if err != nil {
		panic(err)
	}
	reader := bufio.NewReader(os.Stdin)
	var input string
	if len(os.Args) > 1 {
		input = os.Args[1]
	} else {
		fmt.Println("Drop the Deadlock folder here and press Enter:")
		input, _ = reader.ReadString('\n')
	}
	input = strings.Trim(strings.TrimSpace(input), `"`)
	if input == "" {
		return
	}
	err = run(input, filepath.Dir(exe))
	if err != nil {
		fmt.Println("ERROR:", err)
	}
	if len(os.Args) == 1 {
		fmt.Println("Press Enter to close.")
		reader.ReadString('\n')
	}
	if err != nil {
		os.Exit(1)
	}
}
