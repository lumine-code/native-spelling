#include "worker.h"

#include <memory>
#include <utility>

CheckSpellingWorker::CheckSpellingWorker(
    std::vector<uint16_t>&& corpus,
    spellchecker::SpellcheckerImplementation* implementation,
    const Napi::Function& callback,
    const Napi::Object& owner, bool offsets)
    : Napi::AsyncWorker(callback),
      corpus_(std::move(corpus)),
      implementation_(implementation),
      owner_(Napi::Persistent(owner)),
      offsets_(offsets) {}

void CheckSpellingWorker::Execute() {
  std::unique_ptr<spellchecker::SpellcheckerThreadView> view =
      implementation_->CreateThreadView();
  misspelled_ranges_ = view->CheckSpelling(corpus_.data(), corpus_.size());
}

void CheckSpellingWorker::OnOK() {
  Napi::HandleScope scope(Env());
  if (offsets_) {
    // JS string offsets fit in uint32. Use a VM-owned buffer so this also
    // works with Electron's sandboxed V8 heap.
    auto result = Napi::Uint32Array::New(Env(), misspelled_ranges_.size() * 2);
    auto* output = result.Data();
    for (const auto& range : misspelled_ranges_) {
      *output++ = static_cast<uint32_t>(range.start);
      *output++ = static_cast<uint32_t>(range.end);
    }
    Callback().Call({Env().Null(), result});
    owner_.Reset();
    return;
  }
  Napi::Array result = Napi::Array::New(Env(), misspelled_ranges_.size());
  for (size_t index = 0; index < misspelled_ranges_.size(); ++index) {
    Napi::Object range = Napi::Object::New(Env());
    range.Set("start", Napi::Number::New(Env(), misspelled_ranges_[index].start));
    range.Set("end", Napi::Number::New(Env(), misspelled_ranges_[index].end));
    result.Set(index, range);
  }
  Callback().Call({Env().Null(), result});
  owner_.Reset();
}
