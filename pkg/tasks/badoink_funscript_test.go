package tasks

import (
	"path/filepath"
	"testing"
)

func TestNeedsBadoinkRangeExtension(t *testing.T) {
	if !needsBadoinkRangeExtension([]Action{{Pos: 20}, {Pos: 55}, {Pos: 100}}) {
		t.Fatal("expected 20..100 Badoink script to need extension")
	}
	if needsBadoinkRangeExtension([]Action{{Pos: 0}, {Pos: 55}, {Pos: 100}}) {
		t.Fatal("expected full-range script to be skipped")
	}
	if needsBadoinkRangeExtension([]Action{{Pos: 30}, {Pos: 55}, {Pos: 90}}) {
		t.Fatal("expected a non-Badoink range to be skipped")
	}
}

func TestExtendBadoinkActionRange(t *testing.T) {
	actions := extendBadoinkActionRange([]Action{{At: 0, Pos: 20}, {At: 1, Pos: 55}, {At: 2, Pos: 90}, {At: 3, Pos: 100}})
	want := []int{0, 50, 100, 100}
	for i, pos := range want {
		if actions[i].Pos != pos {
			t.Fatalf("action %d: expected %d, got %d", i, pos, actions[i].Pos)
		}
	}
}

func TestBadoinkOriginalPath(t *testing.T) {
	got := badoinkOriginalPath("/videos/demo.funscript")
	want := "/videos/demo.funscript.badoink-original"
	if got != want {
		t.Fatalf("expected %q, got %q", want, got)
	}
}

func TestExtendBadoinkFunscriptCreatesBackup(t *testing.T) {
	path := filepath.Join(t.TempDir(), "badoink.funscript")
	script := Script{Version: "1.0", Range: 100, Actions: []Action{{At: 0, Pos: 20}, {At: 100, Pos: 55}, {At: 200, Pos: 90}, {At: 300, Pos: 100}}}
	if err := writeFunscriptData(path, script); err != nil {
		t.Fatal(err)
	}

	adjusted, err := ExtendBadoinkFunscript(path)
	if err != nil {
		t.Fatal(err)
	}
	if !adjusted {
		t.Fatal("expected compressed Badoink script to be adjusted")
	}

	got, err := LoadFunscriptData(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.Actions[0].Pos != 0 || got.Actions[1].Pos != 50 || got.Actions[2].Pos != 100 || got.Actions[3].Pos != 100 {
		t.Fatalf("unexpected adjusted positions: %#v", got.Actions)
	}
	backup, err := LoadFunscriptData(badoinkOriginalPath(path))
	if err != nil {
		t.Fatal(err)
	}
	if backup.Actions[0].Pos != 20 || backup.Actions[2].Pos != 90 || backup.Actions[3].Pos != 100 {
		t.Fatalf("backup was not preserved: %#v", backup.Actions)
	}
}
