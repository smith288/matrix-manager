// Package youtubefollows provides details for the youtube Follows applet.
package youtubefollows

import (
	_ "embed"

	"tidbyt.dev/community/apps/manifest"
)

//go:embed youtube_follows.star
var source []byte

// New creates a new instance of the youtube Follows applet.
func New() manifest.Manifest {
	return manifest.Manifest{
		ID:          "youtube-follows",
		Name:        "youtube Follows",
		Author:      "Erick Smith",
		Summary:     "youtube Follower Count",
		Desc:        "Display the follower count for a provided screen name.",
		FileName:    "youtube_follows.star",
		PackageName: "youtubefollows",
		Source:      source,
	}
}
