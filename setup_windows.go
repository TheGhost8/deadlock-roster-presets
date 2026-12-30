//go:build windows && setup

package main

import (
	_ "embed"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// Include redistribution notices in the standalone binary as well as the ZIP.
//
//go:embed dist/THIRD_PARTY.txt
var notices string

func message(text string, flags uint32) int32 {
	result, _ := windows.MessageBox(0, windows.StringToUTF16Ptr(text), windows.StringToUTF16Ptr("Deadlock · Наборы героев"), flags|windows.MB_SETFOREGROUND)
	return result
}

func registryPath(hive registry.Key, path, value string, view uint32) string {
	key, err := registry.OpenKey(hive, path, registry.QUERY_VALUE|view)
	if err != nil {
		return ""
	}
	defer key.Close()
	data, _, _ := key.GetStringValue(value)
	return data
}

func locate() []string {
	roots := []string{registryPath(registry.CURRENT_USER, "Software\\Valve\\Steam", "SteamPath", 0)}
	var games []string
	for _, view := range []uint32{registry.WOW64_32KEY, registry.WOW64_64KEY} {
		roots = append(roots, registryPath(registry.LOCAL_MACHINE, "Software\\Valve\\Steam", "InstallPath", view))
		games = append(games, registryPath(registry.LOCAL_MACHINE, "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 1422450", "InstallLocation", view))
	}
	for _, name := range []string{"ProgramFiles(x86)", "ProgramFiles"} {
		if dir := os.Getenv(name); dir != "" {
			roots = append(roots, filepath.Join(dir, "Steam"))
		}
	}
	return gameRoots(append(games, steamGames(roots)...))
}

// Fallback for nonstandard libraries or more than one installed copy.
func chooseFolder() string {
	shell := windows.NewLazySystemDLL("shell32.dll")
	var label, path [windows.MAX_PATH]uint16
	info := struct {
		owner            windows.HWND
		root             uintptr
		display, title   *uint16
		flags            uint32
		callback, lParam uintptr
		image            int32
	}{display: &label[0], title: windows.StringToUTF16Ptr("Выбери папку Deadlock в библиотеке Steam"), flags: 0x01 | 0x10 | 0x40 | 0x200}
	item, _, _ := shell.NewProc("SHBrowseForFolderW").Call(uintptr(unsafe.Pointer(&info)))
	if item == 0 {
		return ""
	}
	defer windows.NewLazySystemDLL("ole32.dll").NewProc("CoTaskMemFree").Call(item)
	ok, _, _ := shell.NewProc("SHGetPathFromIDListW").Call(item, uintptr(unsafe.Pointer(&path[0])))
	if ok == 0 {
		return ""
	}
	return windows.UTF16ToString(path[:])
}

func requireClosed() error {
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(snapshot)
	var entry windows.ProcessEntry32
	entry.Size = uint32(unsafe.Sizeof(entry))
	for err = windows.Process32First(snapshot, &entry); err == nil; err = windows.Process32Next(snapshot, &entry) {
		if strings.EqualFold(windows.UTF16ToString(entry.ExeFile[:]), "deadlock.exe") {
			return errors.New("Закрой Deadlock и запусти установщик снова.")
		}
	}
	if errors.Is(err, windows.ERROR_NO_MORE_FILES) {
		return nil
	}
	return err
}

func setup() error {
	if err := requireClosed(); err != nil {
		return err
	}
	roots := locate()
	var root string
	if len(roots) == 1 {
		root = roots[0]
	} else {
		root = chooseFolder()
		if root == "" {
			return nil
		}
	}
	plan, err := prepare(root)
	if err != nil {
		return err
	}
	if !plan.mod.changed() && !plan.info.changed() {
		message("Эта версия уже установлена.\n\n"+plan.mod.path, windows.MB_ICONINFORMATION)
		return nil
	}
	action := "Установить"
	if plan.mod.before != nil {
		action = "Обновить"
	}
	prompt := action + " мод «Наборы героев»?\n\n" + plan.mod.path
	if plan.info.changed() {
		prompt += "\n\nДобавлю недостающие пути в gameinfo.gi."
	}
	backupRoot, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	backupRoot = filepath.Join(backupRoot, "DeadlockRosterPresets", "Backups")
	if plan.mod.before != nil || plan.info.changed() {
		prompt += "\nПеред заменой сохраню копии файлов."
	}
	prompt += "\n\nПри открытии панели в игре загружается страница GitHub Pages. Запрос к Deadlock API выполняется по кнопке."
	const idYes = 6
	if message(prompt, windows.MB_YESNO|windows.MB_ICONQUESTION) != idYes {
		return nil
	}
	if err := requireClosed(); err != nil {
		return err
	}
	backup, err := plan.install(backupRoot)
	note := ""
	if backup != "" {
		note = "\n\nРезервная копия\n" + backup
	}
	if err != nil {
		return fmt.Errorf("%w%s", err, note)
	}
	message("Готово! Запусти Deadlock и открой выбор героев.\nВверху слева нажми «Наборы героев»."+note, windows.MB_ICONINFORMATION)
	return nil
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--licenses" {
		fmt.Print(notices)
		return
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); err == nil {
		defer windows.CoUninitialize()
	}
	if err := setup(); err != nil {
		message("Установка не завершена.\n\n"+err.Error(), windows.MB_ICONERROR)
		os.Exit(1)
	}
}
