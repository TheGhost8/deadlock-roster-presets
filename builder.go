//go:build !setup

package main

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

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
