#include <memory>
#include <string>
#include <utility>
#include <vector>

#include <napi.h>

#include "spellchecker.h"
#include "spellchecker_hunspell.h"
#ifdef _WIN32
#include "spellchecker_win.h"
#endif
#include "worker.h"

using spellchecker::ALWAYS_USE_HUNSPELL;
using spellchecker::ALWAYS_USE_SYSTEM;
using spellchecker::MisspelledRange;
using spellchecker::SpellcheckerFactory;
using spellchecker::SpellcheckerImplementation;
using spellchecker::USE_SYSTEM_DEFAULTS;

namespace {

Napi::Array RangesToArray(Napi::Env env, const std::vector<MisspelledRange>& ranges) {
  Napi::Array result = Napi::Array::New(env, ranges.size());
  for (size_t index = 0; index < ranges.size(); ++index) {
    Napi::Object range = Napi::Object::New(env);
    range.Set("start", Napi::Number::New(env, ranges[index].start));
    range.Set("end", Napi::Number::New(env, ranges[index].end));
    result.Set(index, range);
  }
  return result;
}

std::vector<uint16_t> ToUtf16Buffer(const Napi::Value& value) {
  const std::u16string text = value.As<Napi::String>().Utf16Value();
  // Include the terminator that flushes the last word, even after embedded NULs.
  return std::vector<uint16_t>(text.data(), text.data() + text.size() + 1);
}

#ifdef _WIN32
// Open, use and release the system service in the same COM apartment.
// Neither the factory nor the checker crosses a libuv thread boundary.
class WindowsCheck : public Napi::AsyncWorker {
 public:
  WindowsCheck(Napi::Env env, std::string language, std::vector<uint16_t> text)
      : Napi::AsyncWorker(env, "native-spelling:checkWindowsSpelling"),
        result_(Napi::Promise::Deferred::New(env)),
        language_(std::move(language)),
        text_(std::move(text)) {}

  Napi::Promise Promise() const { return result_.Promise(); }

  void Execute() override {
    spellchecker::WindowsSpellchecker checker;
    available_ = checker.SetDictionary(language_, "");
    if (available_ && text_.size() > 1)
      ranges_ = checker.CheckSpelling(text_.data(), text_.size());
  }

  void OnOK() override {
    if (available_) result_.Resolve(RangesToArray(Env(), ranges_));
    else result_.Resolve(Env().Null());
  }

  void OnError(const Napi::Error& error) override { result_.Reject(error.Value()); }

 private:
  Napi::Promise::Deferred result_;
  const std::string language_;
  const std::vector<uint16_t> text_;
  bool available_ = false;
  std::vector<MisspelledRange> ranges_;
};

Napi::Value CheckWindowsSpellingAsync(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 2 || !info[0].IsString() || !info[1].IsString()) {
    Napi::TypeError::New(env, "Expected language and text").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto job = std::make_unique<WindowsCheck>(
      env, info[0].As<Napi::String>().Utf8Value(), ToUtf16Buffer(info[1]));
  const auto promise = job->Promise();
  job->Queue();
  if (!env.IsExceptionPending()) job.release();
  return promise;
}
#endif

class Spellchecker : public Napi::ObjectWrap<Spellchecker> {
 public:
  static Napi::Function Define(Napi::Env env) {
    return DefineClass(
        env,
        "Spellchecker",
        {
            InstanceMethod("setSpellcheckerType", &Spellchecker::SetSpellcheckerType),
            InstanceMethod("setDictionary", &Spellchecker::SetDictionary),
            InstanceMethod("loadHunspellAsync", &Spellchecker::LoadHunspellAsync),
            InstanceMethod("getAvailableDictionaries", &Spellchecker::GetAvailableDictionaries),
            InstanceMethod("getCorrectionsForMisspelling", &Spellchecker::GetCorrectionsForMisspelling),
            InstanceMethod("isMisspelled", &Spellchecker::IsMisspelled),
            InstanceMethod("checkSpelling", &Spellchecker::CheckSpelling),
            InstanceMethod("checkSpellingAsyncCallback", &Spellchecker::CheckSpellingAsync),
            InstanceMethod("checkSpellingOffsetsAsyncCallback", &Spellchecker::CheckSpellingOffsetsAsync),
            InstanceMethod("add", &Spellchecker::Add),
            InstanceMethod("remove", &Spellchecker::Remove),
        });
  }

  explicit Spellchecker(const Napi::CallbackInfo& info)
      : Napi::ObjectWrap<Spellchecker>(info), implementation_(nullptr) {}

  ~Spellchecker() override = default;

 private:
  std::unique_ptr<SpellcheckerImplementation> implementation_;

  // Build an isolated dictionary on the libuv pool. Only the owning JS
  // thread may publish it. A synchronous user can claim the wrapper while
  // the load is pending, including by starting a check on another backend.
  class DictionaryLoader : public Napi::AsyncWorker {
   public:
    DictionaryLoader(Napi::Object owner, std::string language, std::string directory)
        : Napi::AsyncWorker(owner.Env(), "native-spelling:loadHunspell"),
          owner_(Napi::Persistent(owner)),
          result_(Napi::Promise::Deferred::New(owner.Env())),
          language_(std::move(language)),
          directory_(std::move(directory)) {}

    Napi::Promise Promise() const { return result_.Promise(); }

    void Execute() override {
      auto checker = std::make_unique<spellchecker::HunspellSpellchecker>();
      if (checker->SetDictionary(language_, directory_)) ready_ = std::move(checker);
    }

    void OnOK() override {
      auto* owner = Spellchecker::Unwrap(owner_.Value());
      if (owner->implementation_) {
        result_.Reject(Napi::Error::New(Env(), "Spellchecker already initialized").Value());
        return;
      }
      owner->implementation_ = std::move(ready_);
      result_.Resolve(Napi::Boolean::New(Env(), owner->implementation_ != nullptr));
    }

    void OnError(const Napi::Error& error) override { result_.Reject(error.Value()); }

   private:
    Napi::ObjectReference owner_;
    Napi::Promise::Deferred result_;
    const std::string language_;
    const std::string directory_;
    std::unique_ptr<SpellcheckerImplementation> ready_;
  };

  Napi::Value LoadHunspellAsync(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 2 || !info[0].IsString() || !info[1].IsString()) {
      Napi::TypeError::New(env, "Expected language and dictionary directory").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    if (implementation_) {
      Napi::Error::New(env, "Spellchecker already initialized").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    auto loader = std::make_unique<DictionaryLoader>(
        info.This().As<Napi::Object>(),
        info[0].As<Napi::String>().Utf8Value(),
        info[1].As<Napi::String>().Utf8Value());
    const auto promise = loader->Promise();
    loader->Queue();
    if (!env.IsExceptionPending()) loader.release();  // AsyncWorker owns queued work.
    return promise;
  }

  SpellcheckerImplementation* EnsureImplementation() {
    if (!implementation_) {
      implementation_.reset(SpellcheckerFactory::CreateSpellchecker(USE_SYSTEM_DEFAULTS));
    }
    return implementation_.get();
  }

  Napi::Value SetSpellcheckerType(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsNumber()) {
      Napi::TypeError::New(env, "Bad argument: missing mode").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    if (implementation_) {
      Napi::Error::New(
          env,
          "Cannot call setSpellcheckerType after the dictionary has been configured or used")
          .ThrowAsJavaScriptException();
      return env.Undefined();
    }

    int type = USE_SYSTEM_DEFAULTS;
    switch (info[0].As<Napi::Number>().Int32Value()) {
      case USE_SYSTEM_DEFAULTS:
        break;
      case ALWAYS_USE_SYSTEM:
        type = ALWAYS_USE_SYSTEM;
        break;
      case ALWAYS_USE_HUNSPELL:
        type = ALWAYS_USE_HUNSPELL;
        break;
      default:
        Napi::RangeError::New(env, "Spellchecker type must be 0, 1, or 2")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }

    implementation_.reset(SpellcheckerFactory::CreateSpellchecker(type));
    return env.Undefined();
  }

  Napi::Value SetDictionary(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 2 || !info[0].IsString() || !info[1].IsString()) {
      Napi::TypeError::New(env, "Bad arguments").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    const std::string language = info[0].As<Napi::String>().Utf8Value();
    const std::string directory = info[1].As<Napi::String>().Utf8Value();
    return Napi::Boolean::New(env, EnsureImplementation()->SetDictionary(language, directory));
  }

  Napi::Value IsMisspelled(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsString()) {
      Napi::TypeError::New(env, "Bad argument").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    return Napi::Boolean::New(
        env, EnsureImplementation()->IsMisspelled(info[0].As<Napi::String>().Utf8Value()));
  }

  Napi::Value CheckSpelling(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsString()) {
      Napi::TypeError::New(env, "Bad argument").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    const auto text = ToUtf16Buffer(info[0]);
    if (text.size() == 1) {
      return Napi::Array::New(env);
    }
    return RangesToArray(env, EnsureImplementation()->CheckSpelling(text.data(), text.size()));
  }

  Napi::Value CheckSpellingAsync(const Napi::CallbackInfo& info) {
    return QueueCheck(info, false);
  }

  Napi::Value CheckSpellingOffsetsAsync(const Napi::CallbackInfo& info) {
    return QueueCheck(info, true);
  }

  Napi::Value QueueCheck(const Napi::CallbackInfo& info, bool offsets) {
    Napi::Env env = info.Env();
    if (info.Length() < 2 || !info[0].IsString() || !info[1].IsFunction()) {
      Napi::TypeError::New(env, "Bad arguments").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    auto worker = std::make_unique<CheckSpellingWorker>(
        ToUtf16Buffer(info[0]),
        EnsureImplementation(),
        info[1].As<Napi::Function>(),
        info.This().As<Napi::Object>(), offsets);
    worker->Queue();
    if (!env.IsExceptionPending()) worker.release();
    return env.Undefined();
  }

  Napi::Value Add(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsString()) {
      Napi::TypeError::New(env, "Bad argument").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    EnsureImplementation()->Add(info[0].As<Napi::String>().Utf8Value());
    return env.Undefined();
  }

  Napi::Value Remove(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsString()) {
      Napi::TypeError::New(env, "Bad argument").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    EnsureImplementation()->Remove(info[0].As<Napi::String>().Utf8Value());
    return env.Undefined();
  }

  Napi::Value GetAvailableDictionaries(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    std::string dictionary_path = ".";
    if (info.Length() > 0) {
      if (!info[0].IsString()) {
        Napi::TypeError::New(env, "Bad argument").ThrowAsJavaScriptException();
        return env.Undefined();
      }
      dictionary_path = info[0].As<Napi::String>().Utf8Value();
    }

    const std::vector<std::string> dictionaries =
        EnsureImplementation()->GetAvailableDictionaries(dictionary_path);
    Napi::Array result = Napi::Array::New(env, dictionaries.size());
    for (size_t index = 0; index < dictionaries.size(); ++index) {
      result.Set(index, Napi::String::New(env, dictionaries[index]));
    }
    return result;
  }

  Napi::Value GetCorrectionsForMisspelling(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    if (info.Length() < 1 || !info[0].IsString()) {
      Napi::TypeError::New(env, "Bad argument").ThrowAsJavaScriptException();
      return env.Undefined();
    }
    const std::vector<std::string> corrections = EnsureImplementation()->GetCorrectionsForMisspelling(
        info[0].As<Napi::String>().Utf8Value());
    Napi::Array result = Napi::Array::New(env, corrections.size());
    for (size_t index = 0; index < corrections.size(); ++index) {
      result.Set(index, Napi::String::New(env, corrections[index]));
    }
    return result;
  }
};

Napi::Object Initialize(Napi::Env env, Napi::Object exports) {
  exports.Set("Spellchecker", Spellchecker::Define(env));
#ifdef _WIN32
  exports.Set("checkWindowsSpellingAsync", Napi::Function::New(env, CheckWindowsSpellingAsync));
#endif
  return exports;
}

}  // namespace

NODE_API_MODULE(spellchecker, Initialize)
