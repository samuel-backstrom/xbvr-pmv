package session

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"net"
	"sync"
	"sync/atomic"
	"time"

	"github.com/xbapps/xbvr/pkg/common"
	"github.com/xbapps/xbvr/pkg/config"
)

type DeoPacket struct {
	Path          string  `json:"path,omitempty"`
	Duration      float64 `json:"duration,omitempty"`
	CurrentTime   float64 `json:"currentTime,omitempty"`
	PlaybackSpeed float64 `json:"playbackSpeed,omitempty"`
	PlayerState   int     `json:"playerState,omitempty"`
}

// DeoCommand is the subset of DeoVR's remote protocol that can be sent to the
// player. Pointers are intentional: zero is meaningful for both CurrentTime
// and PlayerState (PLAYING).
type DeoCommand struct {
	Path          *string  `json:"path,omitempty"`
	CurrentTime   *float64 `json:"currentTime,omitempty"`
	PlaybackSpeed *float64 `json:"playbackSpeed,omitempty"`
	PlayerState   *int     `json:"playerState,omitempty"`
}

const PLAYING = 0
const PAUSED = 1
const FINISHED = 2

var DeoPlayerHost = ""
var DeoRequestHost = ""
var deoRemoteConnected atomic.Bool

var deoCommandQueue struct {
	sync.Mutex
	command *DeoCommand
}

// QueueDeoCommand schedules a command for the next required one-second DeoVR
// remote packet. Commands are deliberately coalesced because DeoVR accepts one
// packet per heartbeat and a stale seek is worse than a newer one.
func QueueDeoCommand(command DeoCommand) error {
	if !deoRemoteConnected.Load() || !config.Config.Interfaces.DeoVR.RemoteEnabled {
		return errors.New("DeoVR remote is not connected or remote mode is disabled")
	}

	deoCommandQueue.Lock()
	deoCommandQueue.command = &command
	deoCommandQueue.Unlock()
	return nil
}

func DeoRemoteConnected() bool {
	return deoRemoteConnected.Load()
}

func nextDeoCommand() interface{} {
	deoCommandQueue.Lock()
	defer deoCommandQueue.Unlock()
	if deoCommandQueue.command == nil {
		return DeoPacket{}
	}
	command := *deoCommandQueue.command
	deoCommandQueue.command = nil
	return command
}

func DeoRemote() {
	lastError := ""
	for {
		go common.PublishWS("remote.state", map[string]interface{}{
			"connected": false,
		})

		err := deoLoop()
		if err != nil {
			if err.Error() != lastError {
				common.Log.Warnf("DeoVR remote connection: %v", err)
				lastError = err.Error()
			}
		} else {
			lastError = ""
		}

		time.Sleep(3 * time.Second)
	}
}

func deoLoop() error {
	if !config.Config.Interfaces.DeoVR.RemoteEnabled {
		return nil
	}
	host := config.Config.Interfaces.DeoVR.RemoteHost
	if host == "" {
		host = DeoPlayerHost
	}
	if host == "" {
		return nil
	}
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, "23554"), 2*time.Second)
	if err != nil {
		return err
	}
	defer conn.Close()
	defer deoRemoteConnected.Store(false)
	deoRemoteConnected.Store(true)
	DeoPlayerHost = host

	common.Log.Info("Connected to DeoVR")

	for {
		if !config.Config.Interfaces.DeoVR.RemoteEnabled || (config.Config.Interfaces.DeoVR.RemoteHost != "" && config.Config.Interfaces.DeoVR.RemoteHost != host) {
			return nil
		}
		// Keep the connection alive while browsing the DeoVR library. Some
		// players send no state packet until a video is open, but still expect
		// the remote client's heartbeat every few seconds.
		err = conn.SetWriteDeadline(time.Now().Add(1 * time.Second))
		if err != nil {
			return err
		}
		packet := encodePacket(nextDeoCommand())
		_, err = conn.Write(packet)
		if err != nil {
			return err
		}

		// Read
		err = conn.SetReadDeadline(time.Now().Add(1500 * time.Millisecond))
		if err != nil {
			return err
		}

		// Check incoming packet length
		lenBuf := make([]byte, 4)
		n, err := io.ReadFull(conn, lenBuf)
		if netErr, ok := err.(net.Error); ok && netErr.Timeout() && n == 0 {
			continue
		}
		if err != nil {
			return err
		}
		bodyLength := binary.LittleEndian.Uint32(lenBuf)

		// Read packet
		if bodyLength > 0 {
			recvBuf := make([]byte, bodyLength)
			_, err = io.ReadFull(conn, recvBuf) // recv data
			if err != nil {
				return err
			}

			packet := decodePacket(recvBuf)
			TrackSessionFromRemote(packet)
		}

		go common.PublishWS("remote.state", map[string]interface{}{
			"connected":       true,
			"deovrHost":       DeoPlayerHost,
			"isPlaying":       isPlaying,
			"currentPosition": currentPosition,
			"sessionStart":    lastSessionStart,
			"sessionEnd":      lastSessionEnd,
			"currentFileID":   currentFileID,
			"currentSceneID":  currentSceneID,
		})
	}
}

func encodePacket(packet interface{}) []byte {
	data, _ := json.Marshal(packet)
	header := make([]byte, 4)
	binary.LittleEndian.PutUint32(header, uint32(len(data)))

	return append(header, data...)
}

func decodePacket(data []byte) DeoPacket {
	var packet DeoPacket
	json.Unmarshal(data, &packet)
	return packet
}
