/* A stand-in for AMD's amdadlx64.dll, compiled against AMD's own header. It
 * proves that the positions and types in src/driver.rs match, without an AMD
 * card. It has an integrated and a discrete card; every feature asked for the
 * integrated one fails.
 *
 * Clone https://github.com/GPUOpen-LibrariesAndSDKs/ADLX, then from a Visual
 * Studio x64 prompt:
 *   cl /LD /I <ADLX> tests\fake_adlx.c /Fe:fake_adlx.dll
 * Put the DLL's full path in LATHE_FAKE_ADLX and run
 *   cargo test --lib amds_header -- --ignored
 */
#include "SDK/Include/ADLX.h"
#include "SDK/Include/I3DSettings.h"

#define CALL ADLX_STD_CALL
#define EXPORT __declspec(dllexport)
static int live; /* objects handed out and not released */
static adlx_long CALL release(void* p) { return --live; }
#define OUT(p, v) (*(p) = (v), ADLX_OK)
#define GIVE(p, v) (live++, *(p) = (void*)(v), ADLX_OK)

static IADLXGPUVtbl gpuV; static IADLXGPU igpu = {&gpuV}, dgpu = {&gpuV};
static ADLX_RESULT CALL type(IADLXGPU* g, ADLX_GPU_TYPE* t) { return OUT(t, g == &dgpu ? GPUTYPE_DISCRETE : GPUTYPE_INTEGRATED); }
static IADLXGPUListVtbl listV; static IADLXGPUList list = {&listV};
static adlx_uint CALL size(IADLXGPUList* l) { return 2; }
static ADLX_RESULT CALL at(IADLXGPUList* l, const adlx_uint i, IADLXGPU** o) { return GIVE(o, i ? &dgpu : &igpu); }

static adlx_bool lag, chill, sharp;
static ADLX_WAIT_FOR_VERTICAL_REFRESH_MODE wait = WFVR_OFF_UNLESS_APP_SPECIFIES;
static ADLX_TESSELLATION_MODE mode; static ADLX_TESSELLATION_LEVEL level = T_LEVEL_64X;

#define FEATURE(T, yes) static T##Vtbl T##V; static T T##O = {&T##V}; \
  static ADLX_RESULT CALL T##Sup(T* p, adlx_bool* b) { return OUT(b, yes); } \
  static ADLX_RESULT CALL T##Get(IADLX3DSettingsServices* s, IADLXGPU* g, T** o) { return g == &dgpu ? GIVE(o, &T##O) : ADLX_FAIL; }
#define SWITCH(T, var) FEATURE(T, 1) \
  static ADLX_RESULT CALL T##Is(T* p, adlx_bool* b) { return OUT(b, var); } \
  static ADLX_RESULT CALL T##Set(T* p, adlx_bool b) { var = b; return ADLX_OK; }
SWITCH(IADLX3DAntiLag, lag) SWITCH(IADLX3DChill, chill) SWITCH(IADLX3DImageSharpening, sharp)
FEATURE(IADLX3DEnhancedSync, 0) FEATURE(IADLX3DWaitForVerticalRefresh, 1) FEATURE(IADLX3DTessellation, 1)
static ADLX_RESULT CALL getWait(IADLX3DWaitForVerticalRefresh* p, ADLX_WAIT_FOR_VERTICAL_REFRESH_MODE* m) { return OUT(m, wait); }
static ADLX_RESULT CALL setWait(IADLX3DWaitForVerticalRefresh* p, ADLX_WAIT_FOR_VERTICAL_REFRESH_MODE m) { wait = m; return ADLX_OK; }
static ADLX_RESULT CALL getMode(IADLX3DTessellation* p, ADLX_TESSELLATION_MODE* m) { return OUT(m, mode); }
static ADLX_RESULT CALL setMode(IADLX3DTessellation* p, ADLX_TESSELLATION_MODE m) { mode = m; return ADLX_OK; }
static ADLX_RESULT CALL getLevel(IADLX3DTessellation* p, ADLX_TESSELLATION_LEVEL* l) { return OUT(l, level); }
static ADLX_RESULT CALL setLevel(IADLX3DTessellation* p, ADLX_TESSELLATION_LEVEL l) { level = l; return ADLX_OK; }

static IADLX3DSettingsServicesVtbl servV; static IADLX3DSettingsServices serv = {&servV};
static IADLXSystemVtbl sysV; static IADLXSystem sys = {&sysV};
static ADLX_RESULT CALL gpus(IADLXSystem* s, IADLXGPUList** o) { return GIVE(o, &list); }
static ADLX_RESULT CALL services(IADLXSystem* s, IADLX3DSettingsServices** o) { return GIVE(o, &serv); }

EXPORT ADLX_RESULT ADLX_CDECL_CALL ADLXQueryFullVersion(adlx_uint64* v) { return OUT(v, 42); }
/* Fails when the previous use left something behind, so leaks are found too. */
EXPORT ADLX_RESULT ADLX_CDECL_CALL ADLXInitialize(adlx_uint64 v, IADLXSystem** o) {
  if (v != 42 || live) return ADLX_BAD_VER;
  sysV.GetGPUs = gpus; sysV.Get3DSettingsServices = services;
  listV.Release = (void*)release; listV.Size = size; listV.At_GPUList = at;
  gpuV.Release = (void*)release; gpuV.Type = type;
  servV.Release = (void*)release;
#define F(T, getter) T##V.Release = (void*)release; T##V.IsSupported = T##Sup; servV.getter = T##Get;
#define S(T, getter) F(T, getter) T##V.IsEnabled = T##Is; T##V.SetEnabled = T##Set;
  S(IADLX3DAntiLag, GetAntiLag) S(IADLX3DChill, GetChill) S(IADLX3DImageSharpening, GetImageSharpening)
  F(IADLX3DEnhancedSync, GetEnhancedSync) F(IADLX3DWaitForVerticalRefresh, GetWaitForVerticalRefresh) F(IADLX3DTessellation, GetTessellation)
  IADLX3DWaitForVerticalRefreshV.GetMode = getWait; IADLX3DWaitForVerticalRefreshV.SetMode = setWait;
  IADLX3DTessellationV.GetMode = getMode; IADLX3DTessellationV.SetMode = setMode;
  IADLX3DTessellationV.GetLevel = getLevel; IADLX3DTessellationV.SetLevel = setLevel;
  return OUT(o, &sys);
}
EXPORT ADLX_RESULT ADLX_CDECL_CALL ADLXTerminate(void) { return ADLX_OK; }
