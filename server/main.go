// newtab-server: serves the built NewTab page (dist/) and two same-origin helpers, stdlib only.
//
//	/nas/*     reverse proxy to controlSite on the NAS (prefix stripped), so the page needs no CORS.
//	/api/gold  24k gold price per gram in JOD from MetalpriceAPI, cached in memory for 9 h.
//	           The key comes from env GOLD_API_KEY, never from the bundle.
//	/api/notes the terminal's scratchpad: one "YYYY-MM-DD text" line per note in -notes.
//	/*         files from -dir; unknown paths fall back to index.html.
//
// Build: go build -o .build/newtab-server server/main.go
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	goldMaxAge     = 9 * time.Hour
	gramsPerOunce  = 31.1035
	goldCurrency   = "JOD"
	maxGoldBodyLen = 64 << 10
)

func main() {
	addr := flag.String("addr", "127.0.0.1:5000", "listen address")
	dir := flag.String("dir", "dist", "built page directory")
	nas := flag.String("nas", "http://192.168.1.2:8080", "controlSite base URL")
	home, _ := os.UserHomeDir()
	notesFile := flag.String("notes", filepath.Join(home, "Documents", "notes.txt"), "scratchpad file")
	flag.Parse()

	target, err := url.Parse(*nas)
	if err != nil {
		log.Fatalf("bad -nas: %v", err)
	}
	if _, err := os.Stat(filepath.Join(*dir, "index.html")); err != nil {
		log.Fatalf("no index.html in %s (run npm run build): %v", *dir, err)
	}

	mux := http.NewServeMux()
	mux.Handle("/nas/", nasProxy(target))
	mux.Handle("GET /api/gold", &gold{key: os.Getenv("GOLD_API_KEY"), client: &http.Client{Timeout: 10 * time.Second}})
	n := &notes{file: *notesFile}
	mux.HandleFunc("GET /api/notes", n.list)
	mux.HandleFunc("POST /api/notes", n.change(addNote))
	mux.HandleFunc("POST /api/notes/done", n.change(removeNote))
	mux.Handle("/", spa(*dir))

	srv := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Printf("newtab on http://%s (NAS %s)", *addr, target)
	log.Fatal(srv.ListenAndServe())
}

// nasProxy forwards /nas/x to <target>/x. controlSite answers start/stop slowly (up to ~60 s), so no
// response timeout here; the page sets its own per-call timeouts.
func nasProxy(target *url.URL) http.Handler {
	p := &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(target)
			r.Out.URL.Path = strings.TrimPrefix(r.In.URL.Path, "/nas")
			r.Out.URL.RawPath = ""
			r.Out.Host = target.Host
			// Same-origin to the browser; don't pass its Origin on, so controlSite treats it like curl.
			r.Out.Header.Del("Origin")
			r.Out.Header.Del("Referer")
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			log.Printf("nas %s %s: %v", r.Method, r.URL.Path, err)
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "NAS unreachable"})
		},
	}
	return p
}

// spa serves files from dir, and index.html for anything that isn't a file.
func spa(dir string) http.Handler {
	files := http.FileServer(http.Dir(dir))
	index := filepath.Join(dir, "index.html")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := filepath.Clean("/" + r.URL.Path)
		if st, err := os.Stat(filepath.Join(dir, clean)); err == nil && !st.IsDir() {
			// Vite puts content-hashed files in /assets: cache them for good.
			if strings.HasPrefix(clean, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			files.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, index)
	})
}

type gold struct {
	key    string
	client *http.Client

	mu      sync.Mutex
	perGram float64
	fetched time.Time
}

func (g *gold) ServeHTTP(w http.ResponseWriter, _ *http.Request) {
	g.mu.Lock()
	defer g.mu.Unlock() // also stops concurrent tabs from each calling the API
	if time.Since(g.fetched) > goldMaxAge {
		p, err := g.fetch()
		if err != nil {
			log.Printf("gold: %v", err)
			if g.fetched.IsZero() {
				writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
				return
			}
			// keep serving the stale price rather than nothing
		} else {
			g.perGram, g.fetched = p, time.Now()
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"per_gram_24k": g.perGram,
		"currency":     goldCurrency,
		"fetched_at":   g.fetched.UTC().Format(time.RFC3339),
	})
}

func (g *gold) fetch() (float64, error) {
	if g.key == "" {
		return 0, errors.New("GOLD_API_KEY not set")
	}
	u := "https://api.metalpriceapi.com/v1/latest?" + url.Values{
		"api_key":    {g.key},
		"base":       {goldCurrency},
		"currencies": {"XAU"},
	}.Encode()
	res, err := g.client.Get(u)
	if err != nil {
		// the error string contains the URL, and so the key
		return 0, errors.New("gold API unreachable")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("gold API: HTTP %d", res.StatusCode)
	}
	var body struct {
		Rates map[string]float64 `json:"rates"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxGoldBodyLen)).Decode(&body); err != nil {
		return 0, fmt.Errorf("gold API: %v", err)
	}
	perOunce := body.Rates[goldCurrency+"XAU"]
	if perOunce <= 0 {
		return 0, errors.New("gold API: no " + goldCurrency + "XAU rate")
	}
	return perOunce / gramsPerOunce, nil
}

const (
	maxNoteLen   = 500 // characters
	maxNotesFile = 1 << 20
)

var errNoteChanged = errors.New("the notes changed in the meantime; run notes again")

// notes is a plain text file, one note per line, so it can also be edited by hand.
type notes struct {
	file string
	mu   sync.Mutex
}

type noteReq struct {
	N    int    `json:"n"` // done: 1-based line, as listed
	Text string `json:"text"`
}

func (n *notes) read() ([]string, error) {
	f, err := os.Open(n.file)
	if errors.Is(err, os.ErrNotExist) {
		return []string{}, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, maxNotesFile+1))
	if err != nil {
		return nil, err
	}
	if len(b) > maxNotesFile { // never write back a cut-off copy
		return nil, errors.New("notes file is over 1 MB")
	}
	lines := []string{}
	for l := range strings.Lines(string(b)) {
		if l = strings.TrimSpace(l); l != "" {
			lines = append(lines, l)
		}
	}
	return lines, nil
}

// write replaces the file atomically, keeping its permissions (new files are private).
func (n *notes) write(lines []string) error {
	mode := os.FileMode(0o600)
	if st, err := os.Stat(n.file); err == nil {
		mode = st.Mode().Perm()
	}
	f, err := os.CreateTemp(filepath.Dir(n.file), ".notes-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	for _, l := range lines {
		fmt.Fprintln(f, l)
	}
	if err := errors.Join(f.Chmod(mode), f.Sync(), f.Close()); err != nil {
		return err
	}
	return os.Rename(f.Name(), n.file)
}

func addNote(lines []string, q noteReq) ([]string, error) {
	text := strings.Join(strings.Fields(q.Text), " ") // one line
	if text == "" || len([]rune(text)) > maxNoteLen {
		return nil, fmt.Errorf("a note needs 1 to %d characters", maxNoteLen)
	}
	return append(lines, time.Now().Format("2006-01-02")+" "+text), nil
}

// removeNote needs the number and the full line, so an edit in between can't remove the wrong note.
func removeNote(lines []string, q noteReq) ([]string, error) {
	if q.N < 1 || q.N > len(lines) || lines[q.N-1] != q.Text {
		return nil, errNoteChanged
	}
	return append(lines[:q.N-1:q.N-1], lines[q.N:]...), nil
}

func (n *notes) list(w http.ResponseWriter, _ *http.Request) {
	n.mu.Lock()
	defer n.mu.Unlock()
	lines, err := n.read()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, lines)
}

func (n *notes) change(edit func([]string, noteReq) ([]string, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// Another website can't send JSON here without a CORS preflight, which this server never allows.
		if t, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); t != "application/json" {
			writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "send application/json"})
			return
		}
		var q noteReq
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&q); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad JSON"})
			return
		}
		n.mu.Lock()
		defer n.mu.Unlock()
		lines, err := n.read()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		lines, err = edit(lines, q)
		if err != nil {
			code := http.StatusBadRequest
			if errors.Is(err, errNoteChanged) {
				code = http.StatusConflict
			}
			writeJSON(w, code, map[string]string{"error": err.Error()})
			return
		}
		if err := n.write(lines); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, lines)
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
