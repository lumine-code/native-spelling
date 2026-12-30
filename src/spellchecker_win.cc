#define _WINSOCKAPI_

#include <spellcheck.h>
#include <uv.h>

#include <windows.h>
#include <guiddef.h>
#include <initguid.h>
#include <string>
#include <algorithm>
#include <cstdlib>

#include "spellchecker.h"
#include "spellchecker_win.h"
#include "spellchecker_hunspell.h"

// NB: No idea why I have to define this myself, you don't have to in a
// standard console app.
DEFINE_GUID(CLSID_SpellCheckerFactory,0x7AB36653,0x1796,0x484B,0xBD,0xFA,0xE7,0x4F,0x1D,0xB7,0xC1,0xDC);
DEFINE_GUID(IID_ISpellCheckerFactory,0x8E018A9D,0x2415,0x4677,0xBF,0x08,0x79,0x4E,0xA6,0x1F,0x94,0xBB);

namespace spellchecker {

std::string ToUTF8(const std::wstring& string) {
  if (string.length() < 1) {
    return std::string();
  }

  // NB: In the pathological case, each character could expand up
  // to 4 bytes in UTF8.
  int cbLen = (string.length()+1) * sizeof(char) * 4;
  std::string result(cbLen, '\0');
  char* buf = result.data();
  int retLen = WideCharToMultiByte(CP_UTF8, 0, string.c_str(), string.length(), buf, cbLen, NULL, NULL);
  result.resize(retLen);
  return result;
}

std::wstring ToWString(const std::string& string) {
  if (string.length() < 1) {
    return std::wstring();
  }

  // NB: If you got really unlucky, every character could be a two-wchar_t
  // surrogate pair
  int cchLen = (string.length()+1) * 2;
  std::wstring result(cchLen, L'\0');
  wchar_t* buf = result.data();
  int retLen = MultiByteToWideChar(CP_UTF8, 0, string.c_str(), strlen(string.c_str()), buf, cchLen);
  result.resize(retLen);
  return result;
}

class Lock {
public:
  Lock(uv_mutex_t &m) : m{m}
  {
    uv_mutex_lock(&this->m);
  }

  ~Lock()
  {
    uv_mutex_unlock(&this->m);
  }

private:
  uv_mutex_t &m;
};

std::vector<MisspelledRange> DoCheckSpelling(ISpellChecker *spellchecker, const uint16_t *text, size_t length)
{
  std::vector<MisspelledRange> result;

  if (spellchecker == NULL) {
    return result;
  }

  IEnumSpellingError* errors = NULL;
  std::wstring wtext(reinterpret_cast<const wchar_t *>(text), length);
  if (FAILED(spellchecker->Check(wtext.c_str(), &errors))) {
    return result;
  }

  ISpellingError *error;
  while (errors->Next(&error) == S_OK) {
    ULONG start, length;
    error->get_StartIndex(&start);
    error->get_Length(&length);

    MisspelledRange range;
    range.start = start;
    range.end = start + length;
    result.push_back(range);
    error->Release();
  }

  errors->Release();
  return result;
}

WindowsSpellcheckerThreadView::WindowsSpellcheckerThreadView(WindowsSpellchecker *impl, DWORD spellcheckerCookie) :
  SpellcheckerThreadView(impl),
  spellchecker{NULL}
{
  if (!spellcheckerCookie) {
    return;
  }

  this->initResult = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  if (FAILED(this->initResult)) {
    return;
  }

  IGlobalInterfaceTable* gTable = NULL;
  HRESULT gTableRes = CoCreateInstance(
    CLSID_StdGlobalInterfaceTable, NULL, CLSCTX_INPROC_SERVER, IID_IGlobalInterfaceTable,
    reinterpret_cast<PVOID*>(&gTable));
  if (FAILED(gTableRes) || !gTable) {
    return;
  }

  Lock tableLock(impl->GetGlobalTableMutex());
  HRESULT intRes = gTable->GetInterfaceFromGlobal(spellcheckerCookie, __uuidof(ISpellChecker),
    reinterpret_cast<PVOID*>(&this->spellchecker));
  gTable->Release();
  if (FAILED(intRes)) {
    this->spellchecker = NULL;
  }
}

WindowsSpellcheckerThreadView::~WindowsSpellcheckerThreadView()
{
  if (spellchecker != NULL) {
    spellchecker->Release();
  }

  if (SUCCEEDED(initResult)) {
    CoUninitialize();
  }
}

std::vector<MisspelledRange> WindowsSpellcheckerThreadView::CheckSpelling(const uint16_t *text, size_t length)
{
  return DoCheckSpelling(spellchecker, text, length);
}

WindowsSpellchecker::WindowsSpellchecker() {
  this->gTable = NULL;
  this->currentSpellcheckerCookie = 0;
  this->spellcheckerFactory = NULL;
  this->currentSpellchecker = NULL;

  // COM initialization is per thread. A pool job can coexist with a checker
  // in another renderer or Node environment in the same process.
  initResult = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  if (FAILED(initResult) && initResult != RPC_E_CHANGED_MODE) return;

  // NB: This will fail on < Win8
  HRESULT hr = CoCreateInstance(
    CLSID_SpellCheckerFactory, NULL, CLSCTX_INPROC_SERVER, IID_ISpellCheckerFactory,
    reinterpret_cast<PVOID*>(&this->spellcheckerFactory));

  if (FAILED(hr)) {
    this->spellcheckerFactory = NULL;
  }

  HRESULT gTableRes = CoCreateInstance(CLSID_StdGlobalInterfaceTable, NULL, CLSCTX_INPROC_SERVER,
    IID_IGlobalInterfaceTable, reinterpret_cast<PVOID*>(&gTable));
  if (FAILED(gTableRes)) {
    this->gTable = NULL;
  }

  gTableMutexOk = uv_mutex_init(&this->gTableMutex) == 0;
}

WindowsSpellchecker::~WindowsSpellchecker() {
  if (this->currentSpellcheckerCookie) {
    this->gTable->RevokeInterfaceFromGlobal(this->currentSpellcheckerCookie);
    this->currentSpellcheckerCookie = 0;
  }

  if (this->currentSpellchecker) {
    this->currentSpellchecker->Release();
    this->currentSpellchecker = NULL;
  }

  if (this->spellcheckerFactory) {
    this->spellcheckerFactory->Release();
    this->spellcheckerFactory = NULL;
  }

  if (this->gTable) {
    this->gTable->Release();
    this->gTable = NULL;
  }

  if (this->gTableMutexOk) {
    uv_mutex_destroy(&this->gTableMutex);
  }

  if (SUCCEEDED(initResult)) {
    CoUninitialize();
  }
}

bool WindowsSpellchecker::IsSupported() {
  return this->spellcheckerFactory && this->gTable && this->gTableMutexOk;
}

// Picks a language for a caller that did not name one. The user's own locale
// first; then its language without the region, because a machine that spell
// checks English is not guaranteed to list `en-US` among its supported tags;
// then whatever the factory does list, so an installation with only one
// language configured still works.
std::wstring WindowsSpellchecker::ResolveDefaultLanguage() {
  if (!this->spellcheckerFactory) {
    return std::wstring();
  }

  std::vector<std::wstring> candidates;

  wchar_t userLocale[LOCALE_NAME_MAX_LENGTH];
  if (GetUserDefaultLocaleName(userLocale, LOCALE_NAME_MAX_LENGTH) > 0) {
    std::wstring locale(userLocale);
    candidates.push_back(locale);

    const size_t region = locale.find(L'-');
    if (region != std::wstring::npos) {
      candidates.push_back(locale.substr(0, region));
    }
  }

  for (const std::wstring& candidate : candidates) {
    BOOL isSupported = FALSE;
    if (FAILED(this->spellcheckerFactory->IsSupported(candidate.c_str(), &isSupported))) {
      continue;
    }

    if (isSupported) return candidate;
  }

  IEnumString* langList;
  if (FAILED(this->spellcheckerFactory->get_SupportedLanguages(&langList))) {
    return std::wstring();
  }

  std::wstring first;
  LPOLESTR supported;
  if (langList->Next(1, &supported, NULL) == S_OK) {
    first.assign(supported);
    CoTaskMemFree(supported);
  }

  langList->Release();
  return first;
}

bool WindowsSpellchecker::SetDictionary(const std::string& language, const std::string& path) {
  if (!IsSupported()) {
    return false;
  }

  if (this->currentSpellcheckerCookie) {
    Lock tableLock(this->gTableMutex);
    this->gTable->RevokeInterfaceFromGlobal(this->currentSpellcheckerCookie);
    this->currentSpellcheckerCookie = 0;
  }

  if (this->currentSpellchecker != NULL) {
    this->currentSpellchecker->Release();
    this->currentSpellchecker = NULL;
    this->currentSpellcheckerCookie = 0;
  }

  // Figure out if we have a dictionary installed for the language they want
  // NB: Hunspell uses underscore to separate language and locale, and Win8 uses
  // dash - if they use the wrong one, just silently replace it for them
  std::string lang = language;
  std::replace(lang.begin(), lang.end(), '_', '-');

  std::wstring wlanguage;

  if (lang.empty()) {
    // An empty language means "whatever the user's system is set to", which is
    // what the macOS implementation has always done and what callers asking for
    // the system checker without naming a locale expect. There is no empty tag
    // to hand the factory, so resolve one.
    wlanguage = this->ResolveDefaultLanguage();
    if (wlanguage.empty()) return false;
  } else {
    wlanguage = ToWString(lang);

    BOOL isSupported;
    if (FAILED(this->spellcheckerFactory->IsSupported(wlanguage.c_str(), &isSupported))) {
      return false;
    }

    if (!isSupported) return false;
  }

  if (FAILED(this->spellcheckerFactory->CreateSpellChecker(wlanguage.c_str(), &this->currentSpellchecker))) {
    return false;
  }

  IUnknown* unknown = NULL;
  HRESULT queryRes = this->currentSpellchecker->QueryInterface(IID_IUnknown, reinterpret_cast<PVOID*>(&unknown));
  if (FAILED(queryRes) || !unknown) {
    this->currentSpellchecker->Release();
    this->currentSpellchecker = NULL;
    this->currentSpellcheckerCookie = 0;
    return false;
  }

  HRESULT regResult = S_OK;
  {
    Lock tableLock(this->gTableMutex);
    regResult = this->gTable->RegisterInterfaceInGlobal(unknown, __uuidof(ISpellChecker*),
      &this->currentSpellcheckerCookie);
  }
  unknown->Release();
  if (FAILED(regResult) || !this->currentSpellcheckerCookie) {
    this->currentSpellchecker->Release();
    this->currentSpellchecker = NULL;
    return false;
  }

  return true;
}

std::vector<std::string> WindowsSpellchecker::GetAvailableDictionaries(const std::string& path) {
  HRESULT hr;

  if (!this->spellcheckerFactory) {
    return std::vector<std::string>();
  }

  IEnumString* langList;
  if (FAILED(hr = this->spellcheckerFactory->get_SupportedLanguages(&langList))) {
    return std::vector<std::string>();
  }

  std::vector<std::string> ret;
  LPOLESTR str;
  while (langList->Next(1, &str, NULL) == S_OK) {
    std::wstring wlang;
    wlang.assign(str);
    ret.push_back(ToUTF8(wlang));

    CoTaskMemFree(str);
  }

  langList->Release();
  return ret;
}

bool WindowsSpellchecker::IsMisspelled(const std::string& word) {
  if (this->currentSpellchecker == NULL) {
    return false;
  }

  IEnumSpellingError* errors = NULL;
  std::wstring wword = ToWString(word);
  if (FAILED(this->currentSpellchecker->Check(wword.c_str(), &errors))) {
    return false;
  }

  bool ret;

  ISpellingError* dontcare;
  HRESULT hr = errors->Next(&dontcare);

  switch (hr) {
  case S_OK:
    // S_OK == There are errors to examine
    ret = true;
    dontcare->Release();
    break;
  case S_FALSE:
    // Worked, but error free
    ret = false;
    break;
  default:
    // Something went pear-shaped
    ret = false;
    break;
  }

  errors->Release();
  return ret;
}

std::vector<MisspelledRange> WindowsSpellchecker::CheckSpelling(const uint16_t *text, size_t length) {
  return DoCheckSpelling(currentSpellchecker, text, length);
}

void WindowsSpellchecker::Add(const std::string& word) {
  if (this->currentSpellchecker == NULL) {
    return;
  }

  std::wstring wword = ToWString(word);
  this->currentSpellchecker->Add(wword.c_str());
}

void WindowsSpellchecker::Remove(const std::string& word) {
  // NB: ISpellChecker has no way to remove words from the dictionary
  return;
}


std::vector<std::string> WindowsSpellchecker::GetCorrectionsForMisspelling(const std::string& word) {
  if (this->currentSpellchecker == NULL) {
    return std::vector<std::string>();
  }

  const std::wstring wword = ToWString(word);
  IEnumString* words = NULL;

  HRESULT hr = this->currentSpellchecker->Suggest(wword.c_str(), &words);

  if (FAILED(hr)) {
    return std::vector<std::string>();
  }

  // NB: S_FALSE == word is spelled correctly
  if (hr == S_FALSE) {
    words->Release();
    return std::vector<std::string>();
  }

  std::vector<std::string> ret;

  LPOLESTR correction;
  while (words->Next(1, &correction, NULL) == S_OK) {
    std::wstring wcorr;
    wcorr.assign(correction);
    ret.push_back(ToUTF8(wcorr));

    CoTaskMemFree(correction);
  }

  words->Release();
  return ret;
}

std::unique_ptr<SpellcheckerThreadView> WindowsSpellchecker::CreateThreadView() {
  return std::unique_ptr<SpellcheckerThreadView>(
    new WindowsSpellcheckerThreadView(this, this->currentSpellcheckerCookie)
  );
}

uv_mutex_t &WindowsSpellchecker::GetGlobalTableMutex()
{
  return this->gTableMutex;
}

SpellcheckerImplementation* SpellcheckerFactory::CreateSpellchecker(int spellcheckerType) {
  bool preferHunspell = getenv("SPELLCHECKER_PREFER_HUNSPELL") && spellcheckerType != ALWAYS_USE_SYSTEM;

  if (spellcheckerType != ALWAYS_USE_HUNSPELL && !preferHunspell) {
    WindowsSpellchecker* ret = new WindowsSpellchecker();

    if (ret->IsSupported()) {
      return ret;
    }

    delete ret;
  }

  return new HunspellSpellchecker();
}

}  // namespace spellchecker
