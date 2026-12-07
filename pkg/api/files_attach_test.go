package api

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/xbapps/xbvr/pkg/models"
)

func TestRenameAttachedFunscriptPreservesAlternatives(t *testing.T) {
	dir := t.TempDir()
	for name, text := range map[string]string{
		"first.funscript": "first script", "alternate.funscript": "second script", "alternate.txt": "third script",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	var attached []models.File
	expected := make(map[string]string)
	for index, tc := range []struct{ source, target, text string }{
		{"first.funscript", "video.funscript", "first script"},
		{"alternate.funscript", "alternate.funscript", "second script"},
		{"alternate.txt", "alternate (2).funscript", "third script"},
	} {
		file := models.File{ID: uint(index + 1), Filename: tc.source, Path: dir, Type: "script"}
		name, err := renameAttachedFunscript(file, "video.mp4", attached)
		if err != nil || name != tc.target {
			t.Fatalf("%s attached as %q, want %q: %v", tc.source, name, tc.target, err)
		}
		file.Filename = name
		attached = append(attached, file)
		expected[name] = tc.text
	}
	for _, file := range attached {
		text, err := os.ReadFile(file.GetPath())
		want := expected[file.Filename]
		if err != nil || string(text) != want {
			t.Fatalf("%s contains %q, want %q: %v", file.Filename, text, want, err)
		}
	}
}
