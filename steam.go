package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// Steam writes quoted key/value pairs and escapes backslashes in libraryfolders.vdf.
var steamField = regexp.MustCompile(`(?im)^[ \t]*"(path|installdir|[0-9]+)"[ \t]+"([^"\r\n]+)"`)

func steamGames(roots []string) []string {
	var games []string
	for _, root := range roots {
		if root == "" {
			continue
		}
		libraries := []string{root}
		for _, name := range []string{"steamapps", "config"} {
			data, err := os.ReadFile(filepath.Join(root, name, "libraryfolders.vdf"))
			if err != nil {
				continue
			}
			for _, m := range steamField.FindAllStringSubmatch(string(data), -1) {
				path := strings.ReplaceAll(m[2], "\\\\", "\\")
				if filepath.IsAbs(path) {
					libraries = append(libraries, path)
				}
			}
		}
		for _, library := range libraries {
			apps := filepath.Join(library, "steamapps")
			data, _ := os.ReadFile(filepath.Join(apps, "appmanifest_1422450.acf"))
			for _, m := range steamField.FindAllStringSubmatch(string(data), -1) {
				if strings.EqualFold(m[1], "installdir") && filepath.IsLocal(m[2]) && filepath.Base(m[2]) == m[2] {
					games = append(games, filepath.Join(apps, "common", m[2]))
				}
			}
			games = append(games, filepath.Join(apps, "common", "Deadlock"))
		}
	}
	return games
}

func gameRoots(candidates []string) []string {
	seen := map[string]bool{}
	var found []string
	for _, root := range candidates {
		root = filepath.Clean(root)
		key := strings.ToLower(root)
		if !filepath.IsAbs(root) || seen[key] {
			continue
		}
		seen[key] = true
		if regular(filepath.Join(root, "game", "bin", "win64", "deadlock.exe")) &&
			regular(filepath.Join(root, "game", "citadel", "gameinfo.gi")) &&
			regular(filepath.Join(root, "game", "citadel", "pak01_dir.vpk")) {
			found = append(found, root)
		}
	}
	return found
}

func regular(path string) bool {
	fi, err := os.Lstat(path)
	return err == nil && fi.Mode().IsRegular()
}
