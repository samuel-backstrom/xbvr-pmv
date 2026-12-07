package server

import "testing"

func TestImageProxyTargetPreservesCoverURL(t *testing.T) {
	tests := []struct {
		name         string
		imageURL     string
		requestQuery string
		wantPath     string
		wantQuery    string
	}{
		{
			name:     "decodes an encoded cover path once",
			imageURL: "https:/cdn.example.com/Scene%20Cover%20%281%29.jpg",
			wantPath: "/700x/https:/cdn.example.com/Scene Cover (1).jpg",
		},
		{
			name:      "separates an upstream query from the image path",
			imageURL:  "https:/cdn.example.com/cover.jpg?w=960&h=640",
			wantPath:  "/700x/https:/cdn.example.com/cover.jpg",
			wantQuery: "w=960&h=640",
		},
		{
			name:         "keeps the query from an existing proxy request",
			imageURL:     "https:/cdn.example.com/cover.jpg",
			requestQuery: "token=abc123",
			wantPath:     "/700x/https:/cdn.example.com/cover.jpg",
			wantQuery:    "token=abc123",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			gotPath, gotQuery := imageProxyTarget("700x", test.imageURL, test.requestQuery)
			if gotPath != test.wantPath || gotQuery != test.wantQuery {
				t.Fatalf("imageProxyTarget() = (%q, %q), want (%q, %q)", gotPath, gotQuery, test.wantPath, test.wantQuery)
			}
		})
	}
}
