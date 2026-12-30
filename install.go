package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/paralin/modlock/source2/panorama"
	"github.com/paralin/modlock/source2/vpk"
)

// Only insert missing entries inside the stock FileSystem / SearchPaths section.
// Preserve the file verbatim otherwise (including BOM, comments, and CRLF).
func withAddons(raw []byte) ([]byte, error) {
	bad := errors.New("Не удалось безопасно настроить SearchPaths в gameinfo.gi. Проверь настройки менеджера модов.")
	if !utf8.Valid(raw) || bytes.Contains(raw, []byte{0}) {
		return nil, bad
	}
	lines := strings.SplitAfter(string(raw), "\n")
	var stack []string
	var prev string
	sections := 0
	base, addons, mod := -1, -1, -1
	for i, line := range lines {
		code, _, _ := strings.Cut(strings.TrimPrefix(line, "\ufeff"), "//")
		code = strings.TrimSpace(strings.ToLower(strings.ReplaceAll(code, "\"", "")))
		if code == "" {
			continue
		}
		switch {
		case strings.HasSuffix(code, "{"):
			name := strings.TrimSpace(strings.TrimSuffix(code, "{"))
			if name == "" {
				name = prev
			}
			stack = append(stack, name)
			if name == "searchpaths" && len(stack) > 1 && stack[len(stack)-2] == "filesystem" {
				sections++
			}
		case code == "}":
			if len(stack) == 0 {
				return nil, bad
			}
			stack = stack[:len(stack)-1]
		case len(stack) > 1 && stack[len(stack)-1] == "searchpaths" && stack[len(stack)-2] == "filesystem":
			fields := strings.Fields(code)
			if len(fields) != 2 {
				if strings.Contains(code, "citadel") {
					return nil, bad
				}
				continue
			}
			path := strings.TrimSuffix(strings.ReplaceAll(fields[1], "\\", "/"), "/")
			switch fields[0] + " " + path {
			case "game citadel":
				if base != -1 {
					return nil, bad
				}
				base = i
			case "game citadel/addons":
				if addons != -1 {
					return nil, bad
				}
				addons = i
			case "mod citadel":
				mod = i
			}
		}
		prev = code
	}
	if len(stack) != 0 || sections != 1 || base < 0 || addons > base {
		return nil, bad
	}
	if addons >= 0 && mod >= 0 {
		return raw, nil
	}
	at := base
	if mod >= 0 && mod < base {
		at = mod
	}
	indent := lines[at][:len(lines[at])-len(strings.TrimLeft(lines[at], " \t"))]
	ending := "\n"
	if strings.HasSuffix(lines[at], "\r\n") {
		ending = "\r\n"
	}
	var insert string
	if addons < 0 {
		insert += indent + "Game\t\t\t\tcitadel/addons" + ending
	}
	if mod < 0 {
		insert += indent + "Mod\t\t\t\tcitadel" + ending
	}
	lines[at] = insert + lines[at]
	return []byte(strings.Join(lines, "")), nil
}

var pakName = regexp.MustCompile("(?i)^pak([0-9]+)_dir[.]vpk$")

// A file number alone is never evidence of ownership. Old releases packaged
// exactly our stylesheet, script and the original roster layout plus our UI.
func addonTarget(dir string) (change, []byte, error) {
	files, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return change{}, nil, err
	}
	xmlName, _ := panorama.Compiled(layout)
	jsName, _ := panorama.Compiled(script)
	cssName, _ := panorama.Compiled(style)
	used := map[string]bool{}
	var found change
	var saved []byte
	for _, file := range files {
		if !pakName.MatchString(file.Name()) {
			continue
		}
		used[strings.ToLower(file.Name())] = true
		path := filepath.Join(dir, file.Name())
		if !regular(path) {
			return change{}, nil, fmt.Errorf("Проверь нестандартный файл %s", path)
		}
		archive, err := vpk.OpenArchive(path)
		if err != nil {
			return change{}, nil, fmt.Errorf("Не удалось проверить мод %s: %w", file.Name(), err)
		}
		_, hasXML := archive.Size(xmlName)
		size, hasJS := archive.Size(jsName)
		_, hasCSS := archive.Size(cssName)
		if !hasXML && !hasJS && !hasCSS {
			continue
		}
		conflict := fmt.Errorf("Мод %s тоже изменяет экран выбора героев. Отключи его перед установкой.", file.Name())
		fi, err := file.Info()
		if err != nil || fi.Size() > 16<<20 || !hasXML || !hasCSS || !hasJS || size > 8<<20 || len(archive.Names()) != 3 {
			return change{}, nil, conflict
		}
		if found.path != "" {
			return change{}, nil, fmt.Errorf("В addons две копии мода — %s и %s. Оставь одну.", filepath.Base(found.path), file.Name())
		}
		blob, err := os.ReadFile(path)
		if err != nil {
			return change{}, nil, err
		}
		parts, err := vpk.Files(blob)
		if err != nil || len(parts) != 3 {
			return change{}, nil, conflict
		}
		js, err := panorama.DecompileFile(jsName, parts[jsName])
		if err != nil || !bytes.Contains(js, []byte("var DLRPToggleMenu =")) ||
			!bytes.Contains(parts[cssName], []byte("DLRP")) || !bytes.Contains(parts[xmlName], []byte("DLRPToggleMenu")) {
			return change{}, nil, conflict
		}
		_, tail, ok := bytes.Cut(js, []byte("const defaults = "))
		decoder := json.NewDecoder(bytes.NewReader(tail))
		var previous json.RawMessage
		if !ok || decoder.Decode(&previous) != nil || !bytes.HasPrefix(bytes.TrimSpace(tail[decoder.InputOffset():]), []byte(";")) {
			return change{}, nil, errors.New("Не удалось прочитать наборы из старой версии. Установка остановлена.")
		}
		saved, err = presets(previous)
		if err != nil {
			return change{}, nil, fmt.Errorf("Не удалось перенести старые наборы: %w", err)
		}
		found = change{path: path, before: blob}
	}
	if found.path != "" {
		return found, saved, nil
	}
	for i := 1; i <= 99; i++ {
		name := fmt.Sprintf("pak%02d_dir.vpk", i)
		if !used[name] {
			return change{path: filepath.Join(dir, name)}, nil, nil
		}
	}
	return change{}, nil, errors.New("В addons нет свободного номера VPK.")
}

type change struct {
	path          string
	before, after []byte
}

type installation struct {
	mod, info change
}

func prepare(root string) (installation, error) {
	if len(gameRoots([]string{root})) != 1 {
		return installation{}, errors.New("Выбери папку Deadlock в библиотеке Steam.")
	}
	dir := filepath.Join(root, "game", "citadel")
	addons := filepath.Join(dir, "addons")
	fi, err := os.Lstat(addons)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return installation{}, err
	}
	if err == nil && !fi.IsDir() {
		return installation{}, fmt.Errorf("Ожидалась обычная папка %s", addons)
	}
	var plan installation
	plan.info.path = filepath.Join(dir, "gameinfo.gi")
	plan.info.before, err = os.ReadFile(plan.info.path)
	if err != nil {
		return installation{}, err
	}
	plan.info.after, err = withAddons(plan.info.before)
	if err != nil {
		return installation{}, err
	}
	target, raw, err := addonTarget(addons)
	if err != nil {
		return installation{}, err
	}
	plan.mod = target
	if raw == nil {
		raw, err = source.ReadFile(config)
	}
	if err != nil {
		return installation{}, err
	}
	xml, err := gameLayout(filepath.Join(dir, "pak01_dir.vpk"))
	if err != nil {
		return installation{}, err
	}
	plan.mod.after, err = build(xml, raw)
	return plan, err
}

func (c change) changed() bool { return !bytes.Equal(c.before, c.after) }

func (c change) check() error {
	if c.before == nil {
		if _, err := os.Lstat(c.path); errors.Is(err, os.ErrNotExist) {
			return nil
		}
	} else if regular(c.path) {
		data, err := os.ReadFile(c.path)
		if err != nil {
			return err
		}
		if bytes.Equal(data, c.before) {
			return nil
		}
	}
	return fmt.Errorf("Файл %s изменился. Запусти установщик заново.", c.path)
}

func (c change) commit() error {
	if err := c.check(); err != nil {
		return err
	}
	if c.after == nil {
		// Roll back a new file only if our own bytes are still there.
		return os.Remove(c.path)
	}
	if c.before == nil {
		out, err := os.OpenFile(c.path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
		if err != nil {
			return err
		}
		_, writeErr := out.Write(c.after)
		if err = errors.Join(writeErr, out.Sync(), out.Close()); err != nil {
			os.Remove(c.path)
		}
		return err
	}
	out, err := os.CreateTemp(filepath.Dir(c.path), ".dlrp-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(out.Name())
	_, writeErr := out.Write(c.after)
	if err = errors.Join(writeErr, out.Sync(), out.Close()); err != nil {
		return err
	}
	if err = c.check(); err != nil {
		return err
	}
	return os.Rename(out.Name(), c.path)
}

func (plan installation) install(backupRoot string) (string, error) {
	var backup string
	for _, c := range []change{plan.mod, plan.info} {
		if err := c.check(); err != nil {
			return "", err
		}
		if !c.changed() || c.before == nil {
			continue
		}
		if backup == "" {
			if err := os.MkdirAll(backupRoot, 0700); err != nil {
				return "", err
			}
			var err error
			backup, err = os.MkdirTemp(backupRoot, time.Now().Format("20060102-150405-"))
			if err != nil {
				return "", err
			}
		}
		if err := os.WriteFile(filepath.Join(backup, filepath.Base(c.path)), c.before, 0600); err != nil {
			return "", err
		}
	}
	if err := os.MkdirAll(filepath.Dir(plan.mod.path), 0755); err != nil {
		return backup, err
	}
	if plan.mod.changed() {
		if err := plan.mod.commit(); err != nil {
			return backup, err
		}
	}
	if plan.info.changed() {
		if err := plan.info.commit(); err != nil {
			if plan.mod.changed() {
				undo := change{plan.mod.path, plan.mod.after, plan.mod.before}
				if undoErr := undo.commit(); undoErr != nil {
					return backup, errors.Join(err, fmt.Errorf("Ошибка отката VPK: %w", undoErr))
				}
			}
			return backup, err
		}
	}
	return backup, nil
}
